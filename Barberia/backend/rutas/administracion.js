const express = require('express');
const router = express.Router();
const db = require('../config/db');
const bcrypt = require('bcryptjs');
const { v2: cloudinary } = require('cloudinary');
const { autenticar, autorizarRoles } = require('../middleware/autenticacion');
const { finalizeCompletedAppointment, resetChangedAppointmentReminders } = require('../servicios/citas');
const { createMailConfiguration } = require('../servicios/correo');
const { notifyBarberOfNewAppointment } = require('../servicios/notificacionesPush');
const {
    AgendaValidationError,
    assertSlotAvailable,
    parseDateTime
} = require('../servicios/agenda');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

class AdminValidationError extends Error {}

const barberPhotoDirectory = path.join(__dirname, '..', 'uploads', 'barberos');
const photoMimeTypes = new Map([
    ['image/jpeg', { extension: 'jpg', signature: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff }],
    ['image/png', { extension: 'png', signature: (buffer) => buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
    ['image/webp', { extension: 'webp', signature: (buffer) => buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP' }]
]);
const cloudinaryCredentials = [
    process.env.CLOUDINARY_CLOUD_NAME,
    process.env.CLOUDINARY_API_KEY,
    process.env.CLOUDINARY_API_SECRET
];
const cloudinaryConfigured = cloudinaryCredentials.every(Boolean);
const cloudinaryPartiallyConfigured = cloudinaryCredentials.some(Boolean) && !cloudinaryConfigured;

if (cloudinaryConfigured) {
    cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET
    });
}

const appointmentStates = new Set([
    'PENDIENTE',
    'CONFIRMADA',
    'COMPLETADA',
    'CANCELADA'
]);

router.use(autenticar, autorizarRoles('ADMIN', 'SUPERADMIN'));

function validId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

function validName(value, maxLength) {
    return typeof value === 'string' &&
        value.trim().length > 0 &&
        value.trim().length <= maxLength;
}

function serviceValues(body) {
    const price = Number(body?.precio);
    const duration = body?.duracion_minutos === undefined
        ? 60
        : Number(body.duracion_minutos);
    if (
        !validName(body?.nombre, 100) ||
        typeof body?.descripcion !== 'string' ||
        body.descripcion.trim().length > 2000 ||
        !Number.isFinite(price) ||
        price < 0 ||
        !Number.isInteger(duration) ||
        duration < 15 ||
        duration > 480
    ) {
        return null;
    }

    return {
        nombre: body.nombre.trim(),
        descripcion: body.descripcion.trim(),
        precio: price,
        duracion_minutos: duration
    };
}

function appointmentValues(body) {
    const idUsuario = validId(body?.id_usuario);
    const idServicio = validId(body?.id_servicio);
    const idEmpleado = validId(body?.id_empleado);
    const dateTime = typeof body?.fecha_hora === 'string'
        ? body.fecha_hora.trim()
        : '';
    const estado = typeof body?.estado === 'string'
        ? body.estado.trim().toUpperCase()
        : 'PENDIENTE';

    if (
        !idUsuario ||
        !idServicio ||
        !idEmpleado ||
        !parseDateTime(dateTime) ||
        !appointmentStates.has(estado)
    ) {
        return null;
    }

    return {
        id_usuario: idUsuario,
        id_servicio: idServicio,
        id_empleado: idEmpleado,
        fecha_hora: `${dateTime.replace('T', ' ')}:00`,
        estado
    };
}

function employeeValues(body) {
    const email = typeof body?.email === 'string'
        ? body.email.trim().toLowerCase()
        : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (
        !validName(body?.nombre, 100) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 150 ||
        (password && password.length < 8)
    ) {
        return null;
    }

    return {
        nombre: body.nombre.trim(),
        email,
        password
    };
}

function employeeServiceIds(body) {
    if (!Array.isArray(body?.id_servicios) || body.id_servicios.length > 100) {
        return null;
    }

    const ids = body.id_servicios.map(validId);
    return ids.some((id) => !id) || new Set(ids).size !== ids.length
        ? null
        : ids;
}

async function barberRoleId(connection) {
    const [roles] = await connection.execute(
        'SELECT id_rol FROM roles WHERE id_rol = 3 AND nombre = ? LIMIT 1',
        ['BARBERO']
    );
    return roles.length ? roles[0].id_rol : null;
}

async function saveBarberAccount(connection, employee, values) {
    if (!employee.id_usuario) {
        if (!values.password) {
            throw new AdminValidationError(
                'Para habilitar el acceso del barbero, ingresa una contraseña inicial de al menos 8 caracteres.'
            );
        }
        const roleId = await barberRoleId(connection);
        if (!roleId) {
            throw new Error('El rol BARBERO con id 3 no está configurado.');
        }
        const passwordHash = await bcrypt.hash(values.password, 10);
        const [result] = await connection.execute(
            `INSERT INTO usuarios (nombre, email, password_hash, id_rol)
            VALUES (?, ?, ?, ?)`,
            [values.nombre, values.email, passwordHash, roleId]
        );
        return result.insertId;
    }

    if (!values.email) {
        throw new AdminValidationError('Ingresa el correo de acceso del barbero.');
    }

    const fields = ['nombre = ?', 'email = ?'];
    const parameters = [values.nombre, values.email];
    if (values.password) {
        fields.push('password_hash = ?');
        parameters.push(await bcrypt.hash(values.password, 10));
    }
    parameters.push(employee.id_usuario, 3);
    const [result] = await connection.execute(
        `UPDATE usuarios SET ${fields.join(', ')} WHERE id_usuario = ? AND id_rol = ?`,
        parameters
    );
    if (result.affectedRows === 0) {
        const [existing] = await connection.execute(
            'SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND id_rol = 3',
            [employee.id_usuario]
        );
        if (!existing.length) {
            throw new AgendaValidationError('La cuenta vinculada ya no tiene el rol BARBERO.');
        }
    }
    return employee.id_usuario;
}

function storedPhotoFilename(photoUrl) {
    const prefix = '/uploads/barberos/';
    if (typeof photoUrl !== 'string' || !photoUrl.startsWith(prefix)) {
        return null;
    }
    const filename = photoUrl.slice(prefix.length);
    return /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(filename) ? filename : null;
}

async function removePhotoFile(filename) {
    if (!filename) {
        return;
    }
    try {
        await fs.unlink(path.join(barberPhotoDirectory, filename));
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error;
        }
    }
}

function uploadCloudinaryPhoto(image) {
    return new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
            {
                folder: process.env.CLOUDINARY_FOLDER || 'cuts-barber/barberos',
                public_id: crypto.randomUUID(),
                overwrite: false,
                resource_type: 'image'
            },
            (error, result) => {
                if (error) {
                    reject(error);
                    return;
                }
                if (!result?.public_id || !result.secure_url) {
                    reject(new Error('Cloudinary no devolvió los datos de la foto.'));
                    return;
                }
                resolve({ publicId: result.public_id, url: result.secure_url });
            }
        );
        uploadStream.end(image);
    });
}

async function removeCloudinaryPhoto(publicId) {
    const result = await cloudinary.uploader.destroy(publicId, {
        resource_type: 'image'
    });
    if (!['ok', 'not found'].includes(result.result)) {
        throw new Error('Cloudinary no confirmó la eliminación de la foto.');
    }
}

async function activeServicesExist(ids) {
    if (ids.length === 0) {
        return true;
    }

    const placeholders = ids.map(() => '?').join(', ');
    const [services] = await db.execute(
        `SELECT id_servicio FROM servicios
        WHERE activo = 1 AND id_servicio IN (${placeholders})`,
        ids
    );
    return services.length === ids.length;
}

async function replaceEmployeeServices(connection, employeeId, serviceIds) {
    await connection.execute(
        'DELETE FROM empleado_servicios WHERE id_empleado = ?',
        [employeeId]
    );
    for (const serviceId of serviceIds) {
        await connection.execute(
            'INSERT INTO empleado_servicios (id_empleado, id_servicio) VALUES (?, ?)',
            [employeeId, serviceId]
        );
    }
}

async function customerRoleId() {
    const [roles] = await db.execute(
        'SELECT id_rol FROM roles WHERE nombre = ? LIMIT 1',
        ['CLIENTE']
    );
    return roles.length ? roles[0].id_rol : null;
}

router.get('/', async (req, res) => {
    try {
        const [servicios] = await db.query(
            `SELECT id_servicio, nombre, precio, descripcion, duracion_minutos, activo
            FROM servicios ORDER BY id_servicio DESC`
        );
        const [empleados] = await db.query(
            `SELECT e.id_empleado, e.nombre, e.activo, e.id_usuario, e.foto_url,
                u.email AS correo_acceso, u.estado AS estado_cuenta,
                u.suspendido_por_admin
            FROM empleados e
            LEFT JOIN usuarios u ON u.id_usuario = e.id_usuario
            ORDER BY e.id_empleado DESC`
        );
        const [employeeServices] = await db.query(
            `SELECT es.id_empleado, es.id_servicio, s.nombre AS servicio
            FROM empleado_servicios es
            INNER JOIN servicios s ON s.id_servicio = es.id_servicio
            ORDER BY s.nombre`
        );
        const employeesById = new Map(
            empleados.map((employee) => [
                employee.id_empleado,
                { ...employee, id_servicios: [], servicios: [] }
            ])
        );
        employeeServices.forEach(({ id_empleado, id_servicio, servicio }) => {
            const employee = employeesById.get(id_empleado);
            if (employee) {
                employee.id_servicios.push(id_servicio);
                employee.servicios.push(servicio);
            }
        });
        const [usuarios] = await db.query(
            `SELECT u.id_usuario, u.nombre, u.telefono, u.email, u.estado,
                u.suspendido_por_admin, u.created_at,
                DATE_FORMAT(u.ultimo_corte_en, '%Y-%m-%dT%H:%i:%s-05:00') AS ultimo_corte,
                u.id_rol, r.nombre AS rol
            FROM usuarios u
            INNER JOIN roles r ON r.id_rol = u.id_rol
            ORDER BY u.id_usuario DESC`
        );
        const [citas] = await db.query(
            `SELECT c.id_cita, c.id_usuario, c.id_servicio, c.id_empleado,
                DATE_FORMAT(c.fecha_hora, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_hora,
                c.duracion_minutos, c.estado,
                u.nombre AS cliente, u.email AS correo_cliente, s.nombre AS servicio,
                e.nombre AS barbero
            FROM citas c
            INNER JOIN usuarios u ON u.id_usuario = c.id_usuario
            INNER JOIN servicios s ON s.id_servicio = c.id_servicio
            LEFT JOIN empleados e ON e.id_empleado = c.id_empleado
            ORDER BY c.fecha_hora DESC`
        );

        res.json({ servicios, empleados: [...employeesById.values()], usuarios, citas });
    } catch (error) {
        console.error('Error al cargar los datos de administración:', error);
        res.status(500).json({
            mensaje: 'No se pudieron cargar los datos de administración.'
        });
    }
});

router.post('/servicios', async (req, res) => {
    const values = serviceValues(req.body);
    if (!values) {
        return res.status(400).json({
            mensaje: 'Ingresa un nombre, un precio válido y una descripción de hasta 2000 caracteres.'
        });
    }

    try {
        const [result] = await db.execute(
            `INSERT INTO servicios (nombre, precio, descripcion, duracion_minutos)
            VALUES (?, ?, ?, ?)`,
            [values.nombre, values.precio, values.descripcion, values.duracion_minutos]
        );
        res.status(201).json({ id: result.insertId, mensaje: 'Servicio creado.' });
    } catch (error) {
        console.error('Error al crear el servicio:', error);
        res.status(500).json({ mensaje: 'No se pudo crear el servicio.' });
    }
});

router.put('/servicios/:id', async (req, res) => {
    const id = validId(req.params.id);
    const values = serviceValues(req.body);
    if (!id || !values) {
        return res.status(400).json({
            mensaje: 'El servicio o sus datos no son válidos.'
        });
    }

    try {
        const [existing] = await db.execute(
            'SELECT id_servicio FROM servicios WHERE id_servicio = ?',
            [id]
        );
        if (existing.length === 0) {
            return res.status(404).json({ mensaje: 'El servicio no existe.' });
        }
        await db.execute(
            `UPDATE servicios
            SET nombre = ?, precio = ?, descripcion = ?, duracion_minutos = ?
            WHERE id_servicio = ?`,
            [values.nombre, values.precio, values.descripcion, values.duracion_minutos, id]
        );
        res.json({ mensaje: 'Servicio actualizado.' });
    } catch (error) {
        console.error('Error al actualizar el servicio:', error);
        res.status(500).json({ mensaje: 'No se pudo actualizar el servicio.' });
    }
});

router.patch('/servicios/:id/estado', async (req, res) => {
    const id = validId(req.params.id);
    const activo = req.body?.activo;
    if (!id || ![0, 1, false, true].includes(activo)) {
        return res.status(400).json({ mensaje: 'El servicio o estado no son válidos.' });
    }

    try {
        const [result] = await db.execute(
            'UPDATE servicios SET activo = ? WHERE id_servicio = ?',
            [Number(Boolean(activo)), id]
        );
        if (result.affectedRows === 0) {
            const [existing] = await db.execute(
                'SELECT id_servicio FROM servicios WHERE id_servicio = ?',
                [id]
            );
            if (existing.length === 0) {
                return res.status(404).json({ mensaje: 'El servicio no existe.' });
            }
        }
        res.json({ mensaje: 'Estado del servicio actualizado.' });
    } catch (error) {
        console.error('Error al cambiar el estado del servicio:', error);
        res.status(500).json({ mensaje: 'No se pudo cambiar el estado del servicio.' });
    }
});

router.delete('/servicios/:id', async (req, res) => {
    const id = validId(req.params.id);
    if (!id) {
        return res.status(400).json({ mensaje: 'El identificador del servicio no es válido.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [services] = await connection.execute(
            'SELECT id_servicio FROM servicios WHERE id_servicio = ? FOR UPDATE',
            [id]
        );
        if (services.length === 0) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'El servicio no existe.' });
        }

        const [appointments] = await connection.execute(
            'SELECT id_cita FROM citas WHERE id_servicio = ? LIMIT 1 FOR UPDATE',
            [id]
        );
        if (appointments.length > 0) {
            await connection.rollback();
            return res.status(409).json({
                mensaje: 'No se puede eliminar un servicio con citas registradas. Archívalo para conservar el historial.'
            });
        }

        await connection.execute(
            'DELETE FROM empleado_servicios WHERE id_servicio = ?',
            [id]
        );
        await connection.execute(
            'DELETE FROM servicios WHERE id_servicio = ?',
            [id]
        );
        await connection.commit();
        res.json({ mensaje: 'Servicio eliminado.' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                mensaje: 'No se puede eliminar un servicio que ya tiene registros asociados. Archívalo para conservar el historial.'
            });
        }
        console.error('Error al eliminar el servicio:', error);
        res.status(500).json({ mensaje: 'No se pudo eliminar el servicio.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.post('/empleados', async (req, res) => {
    const values = employeeValues(req.body);
    const serviceIds = employeeServiceIds(req.body);
    if (!values) {
        return res.status(400).json({
            mensaje: 'Ingresa un nombre, correo de acceso válido y una contraseña inicial de al menos 8 caracteres.'
        });
    }
    if (!serviceIds || !(await activeServicesExist(serviceIds))) {
        return res.status(400).json({ mensaje: 'Selecciona servicios activos válidos para el barbero.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const userId = await saveBarberAccount(connection, { id_usuario: null }, values);
        const [result] = await connection.execute(
            'INSERT INTO empleados (nombre, id_usuario) VALUES (?, ?)',
            [values.nombre, userId]
        );
        await replaceEmployeeServices(connection, result.insertId, serviceIds);
        await connection.commit();
        res.status(201).json({ id: result.insertId, mensaje: 'Barbero creado.' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        if (error instanceof AdminValidationError) {
            return res.status(400).json({ mensaje: error.message });
        }
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ mensaje: 'Ese correo ya está registrado.' });
        }
        console.error('Error al crear el barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo crear el barbero.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.put('/empleados/:id', async (req, res) => {
    const id = validId(req.params.id);
    const values = employeeValues(req.body);
    const serviceIds = employeeServiceIds(req.body);
    if (!id || !values) {
        return res.status(400).json({
            mensaje: 'El barbero, nombre o correo de acceso no son válidos.'
        });
    }
    if (!serviceIds || !(await activeServicesExist(serviceIds))) {
        return res.status(400).json({ mensaje: 'Selecciona servicios activos válidos para el barbero.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [existing] = await connection.execute(
            'SELECT id_empleado, id_usuario FROM empleados WHERE id_empleado = ? FOR UPDATE',
            [id]
        );
        if (existing.length === 0) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'El barbero no existe.' });
        }
        const userId = await saveBarberAccount(connection, existing[0], values);
        await connection.execute(
            'UPDATE empleados SET nombre = ?, id_usuario = ? WHERE id_empleado = ?',
            [values.nombre, userId, id]
        );
        await replaceEmployeeServices(connection, id, serviceIds);
        await connection.commit();
        res.json({ mensaje: 'Barbero actualizado.' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        if (error instanceof AdminValidationError) {
            return res.status(400).json({ mensaje: error.message });
        }
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ mensaje: 'Ese correo ya está registrado.' });
        }
        console.error('Error al actualizar el barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo actualizar el barbero.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.put(
    '/empleados/:id/foto',
    express.raw({ type: [...photoMimeTypes.keys()], limit: '4mb' }),
    async (req, res) => {
        const id = validId(req.params.id);
        const imageType = photoMimeTypes.get(req.get('Content-Type')?.split(';')[0].trim());
        const image = Buffer.isBuffer(req.body) ? req.body : null;
        if (!id || !image || image.length === 0 || !imageType || !imageType.signature(image)) {
            return res.status(400).json({
                mensaje: 'Sube una imagen JPEG, PNG o WebP válida de hasta 4 MB.'
            });
        }

        if (cloudinaryPartiallyConfigured) {
            return res.status(503).json({
                mensaje: 'La configuración de Cloudinary está incompleta. Revisa sus variables en el servidor.'
            });
        }
        if (process.env.NODE_ENV === 'production' && !cloudinaryConfigured) {
            return res.status(503).json({
                mensaje: 'Configura Cloudinary antes de subir fotos en producción.'
            });
        }

        let filename = null;
        let uploadedPhoto = null;
        let photoSaved = false;
        try {
            const [employees] = await db.execute(
                'SELECT foto_url, foto_public_id FROM empleados WHERE id_empleado = ?',
                [id]
            );
            if (!employees.length) {
                return res.status(404).json({ mensaje: 'El barbero no existe.' });
            }
            if (employees[0].foto_public_id && !cloudinaryConfigured) {
                return res.status(503).json({
                    mensaje: 'Configura Cloudinary para reemplazar la foto actual.'
                });
            }

            if (cloudinaryConfigured) {
                uploadedPhoto = await uploadCloudinaryPhoto(image);
            } else {
                filename = `${crypto.randomUUID()}.${imageType.extension}`;
                await fs.mkdir(barberPhotoDirectory, { recursive: true });
                await fs.writeFile(path.join(barberPhotoDirectory, filename), image, { flag: 'wx' });
            }

            const photoUrl = uploadedPhoto?.url || `/uploads/barberos/${filename}`;
            await db.execute(
                'UPDATE empleados SET foto_url = ?, foto_public_id = ? WHERE id_empleado = ?',
                [photoUrl, uploadedPhoto?.publicId || null, id]
            );
            photoSaved = true;
            try {
                if (employees[0].foto_public_id) {
                    await removeCloudinaryPhoto(employees[0].foto_public_id);
                } else {
                    await removePhotoFile(storedPhotoFilename(employees[0].foto_url));
                }
            } catch (error) {
                console.error('No se pudo retirar la foto anterior del barbero:', error);
                return res.json({
                    foto_url: photoUrl,
                    mensaje: 'La foto se actualizó, pero no se pudo retirar la imagen anterior.'
                });
            }
            res.json({ foto_url: photoUrl, mensaje: 'Foto del barbero actualizada.' });
        } catch (error) {
            if (!photoSaved) {
                try {
                    if (uploadedPhoto) {
                        await removeCloudinaryPhoto(uploadedPhoto.publicId);
                    } else {
                        await removePhotoFile(filename);
                    }
                } catch (cleanupError) {
                    console.error('No se pudo limpiar la foto temporal del barbero:', cleanupError);
                }
            }
            console.error('Error al guardar la foto del barbero:', error);
            res.status(500).json({ mensaje: 'No se pudo guardar la foto del barbero.' });
        }
    }
);

router.patch('/empleados/:id/estado', async (req, res) => {
    const id = validId(req.params.id);
    const activo = req.body?.activo;
    if (!id || ![0, 1, false, true].includes(activo)) {
        return res.status(400).json({ mensaje: 'El barbero o estado no son válidos.' });
    }

    try {
        const [employees] = await db.execute(
            `SELECT e.id_empleado, e.id_usuario, u.estado, u.suspendido_por_admin
            FROM empleados e
            LEFT JOIN usuarios u ON u.id_usuario = e.id_usuario
            WHERE e.id_empleado = ?`,
            [id]
        );
        if (employees.length === 0) {
            return res.status(404).json({ mensaje: 'El barbero no existe.' });
        }
        if (
            activo &&
            employees[0].id_usuario &&
            (Number(employees[0].estado) !== 1 || Number(employees[0].suspendido_por_admin) === 1)
        ) {
            return res.status(409).json({
                mensaje: 'Activa o desbloquea la cuenta del barbero antes de habilitar sus reservas.'
            });
        }
        await db.execute(
            'UPDATE empleados SET activo = ? WHERE id_empleado = ?',
            [Number(Boolean(activo)), id]
        );
        res.json({ mensaje: 'Estado del barbero actualizado.' });
    } catch (error) {
        console.error('Error al cambiar el estado del barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo cambiar el estado del barbero.' });
    }
});

router.patch('/empleados/:id/bloqueo', async (req, res) => {
    const id = validId(req.params.id);
    const bloqueado = req.body?.bloqueado;
    if (!id || ![0, 1, false, true].includes(bloqueado)) {
        return res.status(400).json({ mensaje: 'El barbero o estado de bloqueo no son válidos.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [employees] = await connection.execute(
            'SELECT id_usuario FROM empleados WHERE id_empleado = ? FOR UPDATE',
            [id]
        );
        if (employees.length === 0) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'El barbero no existe.' });
        }
        if (!employees[0].id_usuario) {
            await connection.rollback();
            return res.status(409).json({ mensaje: 'Este barbero no tiene una cuenta de acceso para bloquear.' });
        }

        const roleId = await barberRoleId(connection);
        if (!roleId) {
            await connection.rollback();
            return res.status(500).json({ mensaje: 'No está configurado el rol BARBERO.' });
        }
        const [result] = await connection.execute(
            `UPDATE usuarios
            SET estado = ?, suspendido_por_admin = ?
            WHERE id_usuario = ? AND id_rol = ?`,
            [0, Number(Boolean(bloqueado)), employees[0].id_usuario, roleId]
        );
        if (result.affectedRows === 0) {
            const [account] = await connection.execute(
                'SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND id_rol = ?',
                [employees[0].id_usuario, roleId]
            );
            if (account.length === 0) {
                await connection.rollback();
                return res.status(409).json({ mensaje: 'La cuenta vinculada ya no tiene el rol BARBERO.' });
            }
        }
        if (bloqueado) {
            await connection.execute(
                'UPDATE empleados SET activo = 0 WHERE id_empleado = ?',
                [id]
            );
        }
        await connection.commit();
        res.json({ mensaje: bloqueado ? 'Cuenta del barbero bloqueada.' : 'Cuenta del barbero desbloqueada.' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al bloquear o desbloquear la cuenta del barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo actualizar el bloqueo del barbero.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.delete('/empleados/:id', async (req, res) => {
    const id = validId(req.params.id);
    if (!id) {
        return res.status(400).json({ mensaje: 'El identificador del barbero no es válido.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [employees] = await connection.execute(
            'SELECT id_empleado, id_usuario, foto_url, foto_public_id FROM empleados WHERE id_empleado = ? FOR UPDATE',
            [id]
        );
        if (employees.length === 0) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'El barbero no existe.' });
        }
        let roleId = null;
        if (employees[0].id_usuario) {
            roleId = await barberRoleId(connection);
            if (!roleId) {
                await connection.rollback();
                return res.status(500).json({ mensaje: 'No está configurado el rol BARBERO.' });
            }
            const [account] = await connection.execute(
                'SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND id_rol = ? FOR UPDATE',
                [employees[0].id_usuario, roleId]
            );
            if (account.length === 0) {
                await connection.rollback();
                return res.status(409).json({ mensaje: 'La cuenta vinculada ya no tiene el rol BARBERO.' });
            }
        }

        const [appointments] = await connection.execute(
            `SELECT id_cita FROM citas
            WHERE id_empleado = ? OR id_usuario = ?
            LIMIT 1 FOR UPDATE`,
            [id, employees[0].id_usuario || 0]
        );
        if (appointments.length > 0) {
            await connection.rollback();
            return res.status(409).json({
                mensaje: 'No se puede eliminar un barbero con citas registradas. Desactívalo para conservar el historial.'
            });
        }

        await connection.execute(
            'DELETE FROM empleado_servicios WHERE id_empleado = ?',
            [id]
        );
        await connection.execute(
            'DELETE FROM empleados WHERE id_empleado = ?',
            [id]
        );
        if (employees[0].id_usuario) {
            await connection.execute(
                'DELETE FROM usuarios WHERE id_usuario = ? AND id_rol = ?',
                [employees[0].id_usuario, roleId]
            );
        }
        await connection.commit();
        let photoCleanupFailed = false;
        if (employees[0].foto_public_id) {
            try {
                await removeCloudinaryPhoto(employees[0].foto_public_id);
            } catch (error) {
                console.error('No se pudo eliminar la foto del barbero en Cloudinary:', error);
                photoCleanupFailed = true;
            }
        } else if (employees[0].foto_url) {
            try {
                await removePhotoFile(storedPhotoFilename(employees[0].foto_url));
            } catch (error) {
                console.error('No se pudo eliminar la foto del barbero:', error);
                photoCleanupFailed = true;
            }
        }
        res.json({
            mensaje: photoCleanupFailed
                ? 'Barbero eliminado, pero no se pudo eliminar su foto del almacenamiento.'
                : 'Barbero eliminado.'
        });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al eliminar el barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo eliminar el barbero.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.post('/usuarios', async (req, res) => {
    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const telefono = typeof req.body?.telefono === 'string' ? req.body.telefono.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (
        !validName(nombre, 100) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 150 ||
        !telefono ||
        telefono.length > 20 ||
        password.length < 8
    ) {
        return res.status(400).json({
            mensaje: 'Completa nombre, correo, teléfono y contraseña (mínimo 8 caracteres).'
        });
    }

    try {
        const roleId = await customerRoleId();
        if (!roleId) {
            return res.status(500).json({ mensaje: 'No está configurado el rol de cliente.' });
        }
        const passwordHash = await bcrypt.hash(password, 10);
        const [result] = await db.execute(
            `INSERT INTO usuarios (nombre, telefono, email, password_hash, id_rol)
            VALUES (?, ?, ?, ?, ?)`,
            [nombre, telefono, email, passwordHash, roleId]
        );
        res.status(201).json({ id: result.insertId, mensaje: 'Cliente creado.' });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ mensaje: 'Ese correo o teléfono ya está registrado.' });
        }
        console.error('Error al crear el cliente:', error);
        res.status(500).json({ mensaje: 'No se pudo crear el cliente.' });
    }
});

router.put('/usuarios/:id', async (req, res) => {
    const id = validId(req.params.id);
    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const telefono = typeof req.body?.telefono === 'string' ? req.body.telefono.trim() : '';

    if (
        !id ||
        !validName(nombre, 100) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 150 ||
        !telefono ||
        telefono.length > 20
    ) {
        return res.status(400).json({ mensaje: 'Los datos del cliente no son válidos.' });
    }

    try {
        const roleId = await customerRoleId();
        const [existing] = await db.execute(
            'SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND id_rol = ?',
            [id, roleId]
        );
        if (existing.length === 0) {
            return res.status(404).json({ mensaje: 'El cliente no existe.' });
        }
        await db.execute(
            'UPDATE usuarios SET nombre = ?, email = ?, telefono = ? WHERE id_usuario = ?',
            [nombre, email, telefono, id]
        );
        res.json({ mensaje: 'Cliente actualizado.' });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ mensaje: 'Ese correo o teléfono ya está registrado.' });
        }
        console.error('Error al actualizar el cliente:', error);
        res.status(500).json({ mensaje: 'No se pudo actualizar el cliente.' });
    }
});

router.patch('/usuarios/:id/estado', async (req, res) => {
    const id = validId(req.params.id);
    const estado = req.body?.estado;
    const suspendidoPorAdmin = req.body?.suspendido_por_admin === undefined
        ? !estado
        : req.body.suspendido_por_admin;
    const motivo = req.body?.motivo === undefined ? 'OTRO' : req.body.motivo;
    if (
        !id ||
        ![0, 1, false, true].includes(estado) ||
        ![0, 1, false, true].includes(suspendidoPorAdmin) ||
        (estado && suspendidoPorAdmin) ||
        !['OTRO', 'INACTIVIDAD'].includes(motivo) ||
        (motivo === 'INACTIVIDAD' && estado)
    ) {
        return res.status(400).json({ mensaje: 'El cliente o estado no son válidos.' });
    }

    let connection;
    try {
        const roleId = await customerRoleId();
        if (!roleId) {
            return res.status(500).json({ mensaje: 'No está configurado el rol de cliente.' });
        }
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [customers] = await connection.execute(
            `SELECT id_usuario, nombre, email, estado, suspendido_por_admin
            FROM usuarios
            WHERE id_usuario = ? AND id_rol = ? FOR UPDATE`,
            [id, roleId]
        );
        if (!customers.length) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'El cliente no existe.' });
        }
        const customer = customers[0];
        await connection.execute(
            `UPDATE usuarios
            SET estado = ?, suspendido_por_admin = ?
            WHERE id_usuario = ? AND id_rol = ?`,
            [Number(Boolean(estado)), Number(Boolean(suspendidoPorAdmin)), id, roleId]
        );
        await connection.commit();
        connection.release();
        connection = null;

        let mensaje = 'Estado del cliente actualizado.';
        const statusChanged = Number(customer.estado) !== Number(Boolean(estado)) ||
            Number(customer.suspendido_por_admin) !== Number(Boolean(suspendidoPorAdmin));
        if (motivo === 'INACTIVIDAD' && statusChanged && !Number(Boolean(estado))) {
            if (!customer.email) {
                mensaje += ' No se envió el correo porque el cliente no tiene un correo registrado.';
            } else {
                try {
                    const mailConfiguration = createMailConfiguration();
                    const accountStatus = suspendidoPorAdmin ? 'bloqueada' : 'desactivada';
                    await mailConfiguration.transporter.sendMail({
                        from: mailConfiguration.from,
                        to: customer.email,
                        subject: `Tu cuenta fue ${accountStatus} | Cuts Barber`,
                        text: [
                            `Hola ${customer.nombre},`,
                            '',
                            `Te informamos que tu cuenta de Cuts Barber fue ${accountStatus} por inactividad.`,
                            'Si consideras que esto es un error, comunícate con Cuts Barber para solicitar ayuda.'
                        ].join('\n')
                    });
                } catch (error) {
                    console.error('Error al notificar por correo la inactividad del cliente:', error);
                    mensaje += ' La cuenta se actualizó, pero no se pudo enviar el correo.';
                }
            }
        }
        res.json({ mensaje });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al cambiar el estado del cliente:', error);
        res.status(500).json({ mensaje: 'No se pudo cambiar el estado del cliente.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.delete('/usuarios/:id', async (req, res) => {
    const id = validId(req.params.id);
    if (!id) {
        return res.status(400).json({ mensaje: 'El identificador del cliente no es válido.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const roleId = await customerRoleId();
        if (!roleId) {
            await connection.rollback();
            return res.status(500).json({ mensaje: 'No está configurado el rol de cliente.' });
        }
        const [customers] = await connection.execute(
            'SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND id_rol = ? FOR UPDATE',
            [id, roleId]
        );
        if (customers.length === 0) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'El cliente no existe.' });
        }
        const [appointments] = await connection.execute(
            'SELECT id_cita FROM citas WHERE id_usuario = ? LIMIT 1 FOR UPDATE',
            [id]
        );
        if (appointments.length > 0) {
            await connection.rollback();
            return res.status(409).json({
                mensaje: 'No se puede eliminar un cliente con citas registradas. Desactívalo o bloquéalo para conservar su historial.'
            });
        }

        await connection.execute(
            'DELETE FROM usuarios WHERE id_usuario = ? AND id_rol = ?',
            [id, roleId]
        );
        await connection.commit();
        res.json({ mensaje: 'Cliente eliminado.' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al eliminar el cliente:', error);
        res.status(500).json({ mensaje: 'No se pudo eliminar el cliente.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.post('/citas', async (req, res) => {
    const values = appointmentValues(req.body);
    if (!values) {
        return res.status(400).json({ mensaje: 'Revisa cliente, servicio, fecha y estado de la cita.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [employees] = await connection.execute(
            `SELECT e.id_empleado
            FROM empleados e
            INNER JOIN empleado_servicios es ON es.id_empleado = e.id_empleado
            WHERE e.id_empleado = ? AND es.id_servicio = ? AND e.activo = 1
            FOR UPDATE`,
            [values.id_empleado, values.id_servicio]
        );
        const [customers] = await connection.execute(
            'SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND id_rol = ? AND estado = 1',
            [values.id_usuario, await customerRoleId()]
        );
        if (!customers.length || !employees.length) {
            await connection.rollback();
            return res.status(400).json({
                mensaje: 'Selecciona un cliente, servicio y barbero activos compatibles.'
            });
        }
        const duration = await assertSlotAvailable(connection, {
            ...values,
            fecha_hora: values.fecha_hora.replace(' ', 'T').slice(0, 16),
            incluir_pasadas: true
        });
        const [result] = await connection.execute(
            `INSERT INTO citas
                (id_usuario, id_servicio, id_empleado, fecha_hora, duracion_minutos, estado)
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                values.id_usuario,
                values.id_servicio,
                values.id_empleado,
                values.fecha_hora,
                duration,
                values.estado
            ]
        );
        if (values.estado === 'COMPLETADA') {
            await finalizeCompletedAppointment(connection, result.insertId);
        }
        await connection.commit();
        if (['PENDIENTE', 'CONFIRMADA'].includes(values.estado)) {
            try {
                await notifyBarberOfNewAppointment(db, result.insertId);
            } catch (error) {
                console.error(
                    `La cita ${result.insertId} se creó, pero no se pudo notificar al barbero:`,
                    error
                );
            }
        }
        res.status(201).json({
            id: result.insertId,
            mensaje: values.estado === 'COMPLETADA'
                ? 'Cita completada, retirada de la agenda y disponible para calificación.'
                : 'Cita creada.'
        });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        if (error instanceof AgendaValidationError) {
            return res.status(400).json({ mensaje: error.message });
        }
        console.error('Error al crear la cita:', error);
        res.status(500).json({ mensaje: 'No se pudo crear la cita.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.put('/citas/:id', async (req, res) => {
    const id = validId(req.params.id);
    const values = appointmentValues(req.body);
    if (!id || !values) {
        return res.status(400).json({ mensaje: 'La cita o sus datos no son válidos.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [existing] = await connection.execute(
            'SELECT id_cita, duracion_minutos, estado FROM citas WHERE id_cita = ? FOR UPDATE',
            [id]
        );
        if (existing.length === 0) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'La cita no existe.' });
        }
        const [employees] = await connection.execute(
            `SELECT e.id_empleado
            FROM empleados e
            INNER JOIN empleado_servicios es ON es.id_empleado = e.id_empleado
            WHERE e.id_empleado = ? AND es.id_servicio = ? AND e.activo = 1
            FOR UPDATE`,
            [values.id_empleado, values.id_servicio]
        );
        const [customers] = await connection.execute(
            'SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND id_rol = ? AND estado = 1',
            [values.id_usuario, await customerRoleId()]
        );
        if (!customers.length || !employees.length) {
            await connection.rollback();
            return res.status(400).json({
                mensaje: 'Selecciona un cliente, servicio y barbero activos compatibles.'
            });
        }
        const duration = values.estado === 'CANCELADA'
            ? Number(existing[0].duracion_minutos)
            : await assertSlotAvailable(connection, {
                ...values,
                fecha_hora: values.fecha_hora.replace(' ', 'T').slice(0, 16),
                incluir_pasadas: true,
                excluir_cita_id: id
            });
        await resetChangedAppointmentReminders(connection, id, values);
        await connection.execute(
            `UPDATE citas
            SET id_usuario = ?, id_servicio = ?, id_empleado = ?, fecha_hora = ?,
                duracion_minutos = ?, estado = ?
            WHERE id_cita = ?`,
            [
                values.id_usuario,
                values.id_servicio,
                values.id_empleado,
                values.fecha_hora,
                duration,
                values.estado,
                id
            ]
        );
        if (values.estado === 'COMPLETADA') {
            await finalizeCompletedAppointment(connection, id);
        }
        await connection.commit();
        res.json({
            mensaje: values.estado === 'COMPLETADA'
                ? 'Cita completada, retirada de la agenda y disponible para calificación.'
                : 'Cita actualizada.'
        });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        if (error instanceof AgendaValidationError) {
            return res.status(400).json({ mensaje: error.message });
        }
        console.error('Error al actualizar la cita:', error);
        res.status(500).json({ mensaje: 'No se pudo actualizar la cita.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.delete('/citas/:id', async (req, res) => {
    const id = validId(req.params.id);
    if (!id) {
        return res.status(400).json({ mensaje: 'El identificador de la cita no es válido.' });
    }

    try {
        const [result] = await db.execute(
            'DELETE FROM citas WHERE id_cita = ?',
            [id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ mensaje: 'La cita no existe.' });
        }
        res.json({ mensaje: 'Cita eliminada permanentemente.' });
    } catch (error) {
        console.error('Error al eliminar la cita:', error);
        res.status(500).json({ mensaje: 'No se pudo eliminar la cita.' });
    }
});

module.exports = router;
