const express = require('express');
const router = express.Router();
const db = require('../config/db');
const multer = require('multer');
const { v2: cloudinary } = require('cloudinary');

const { autenticar, autorizarRoles } = require('../middleware/autenticacion');
const { finalizeCompletedAppointment } = require('../servicios/citas');
const { parseDateTime } = require('../servicios/agenda');
const { validBlock, validHourlyBlocks } = require('../servicios/bloqueos');

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, callback) => {
        const allowedTypes = [
            'image/jpeg',
            'image/png',
            'image/webp'
        ];

        if (!allowedTypes.includes(file.mimetype)) {
            return callback(new Error('Solo se permiten imágenes JPG, PNG o WebP.'));
        }

        callback(null, true);
    }
});

router.use(autenticar, autorizarRoles('BARBERO'));

async function findActiveEmployee(userId, connection) {
    const [employees] = await connection.execute(
        `SELECT id_empleado, nombre, foto_url, descripcion
        FROM empleados
        WHERE id_usuario = ? AND activo = 1
        LIMIT 1`,
        [userId]
    );
    return employees[0] || null;
}

function validSchedule(values) {
    if (!Array.isArray(values) || values.length > 7) {
        return null;
    }

    const days = new Set();
    const schedules = [];
    for (const item of values) {
        const day = Number(item?.dia_semana);
        const start = typeof item?.hora_inicio === 'string' ? item.hora_inicio : '';
        const end = typeof item?.hora_fin === 'string' ? item.hora_fin : '';
        if (
            !Number.isInteger(day) ||
            day < 0 ||
            day > 6 ||
            days.has(day) ||
            !/^([01]\d|2[0-3]):[0-5]\d$/.test(start) ||
            !/^([01]\d|2[0-3]):[0-5]\d$/.test(end) ||
            start >= end
        ) {
            return null;
        }
        days.add(day);
        schedules.push({ dia_semana: day, hora_inicio: start, hora_fin: end });
    }
    return schedules;
}

function currentDateInBogota() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Bogota',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
}

function timeToMinutes(value) {
    return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
}

router.get('/me', async (req, res) => {
    try {
        const employee = await findActiveEmployee(req.usuario.id_usuario, db);
        if (!employee) {
            return res.status(404).json({ mensaje: 'No hay un perfil activo asociado a esta cuenta.' });
        }
        const [schedules] = await db.execute(
            `SELECT dia_semana, TIME_FORMAT(hora_inicio, '%H:%i') AS hora_inicio,
                TIME_FORMAT(hora_fin, '%H:%i') AS hora_fin
            FROM horarios_empleados
            WHERE id_empleado = ?
            ORDER BY dia_semana`,
            [employee.id_empleado]
        );
        res.json({ ...employee, horarios: schedules });
    } catch (error) {
        console.error('Error al consultar el perfil del barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo consultar el perfil del barbero.' });
    }
});

router.get('/bloqueos', async (req, res) => {
    try {
        const employee = await findActiveEmployee(req.usuario.id_usuario, db);
        if (!employee) {
            return res.status(404).json({ mensaje: 'No hay un perfil activo asociado a esta cuenta.' });
        }
        const [blocks] = await db.execute(
            `SELECT id_bloqueo,
                DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha,
                TIME_FORMAT(hora_inicio, '%H:%i') AS hora_inicio,
                TIME_FORMAT(hora_fin, '%H:%i') AS hora_fin
            FROM bloqueos_horarios
            WHERE id_empleado = ? AND fecha >= ?
            ORDER BY fecha, hora_inicio`,
            [employee.id_empleado, currentDateInBogota()]
        );
        res.json(blocks);
    } catch (error) {
        console.error('Error al consultar los bloqueos del barbero:', error);
        if (error.code === 'ER_NO_SUCH_TABLE') {
            return res.status(503).json({
                mensaje: 'La base de datos aún no está preparada para los bloqueos. Ejecuta la migración 011_barber_schedule_blocks.sql.'
            });
        }
        res.status(500).json({ mensaje: 'No se pudieron consultar los bloqueos.' });
    }
});

router.post('/bloqueos', async (req, res) => {
    const hourlySelection = Array.isArray(req.body?.horas);
    const blocks = hourlySelection
        ? validHourlyBlocks(req.body)
        : [validBlock(req.body)].filter(Boolean);
    if (!blocks || !blocks.length) {
        return res.status(400).json({
            mensaje: 'Selecciona una fecha futura y una o más horas válidas.'
        });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [employees] = await connection.execute(
            `SELECT id_empleado FROM empleados
            WHERE id_usuario = ? AND activo = 1
            LIMIT 1 FOR UPDATE`,
            [req.usuario.id_usuario]
        );
        if (!employees.length) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'No hay un perfil activo asociado a esta cuenta.' });
        }

        const employeeId = employees[0].id_empleado;

        if (hourlySelection) {
            const selectedDate = parseDateTime(`${blocks[0].fecha}T${blocks[0].hora_inicio}`);
            const [schedules] = await connection.execute(
                `SELECT TIME_FORMAT(hora_inicio, '%H:%i') AS hora_inicio,
                    TIME_FORMAT(hora_fin, '%H:%i') AS hora_fin
                FROM horarios_empleados
                WHERE id_empleado = ? AND dia_semana = ?
                LIMIT 1 FOR UPDATE`,
                [employeeId, selectedDate.weekday]
            );
            const schedule = schedules[0];
            if (
                !schedule ||
                blocks.some((block) =>
                    block.hora_inicio < schedule.hora_inicio ||
                    block.hora_fin > schedule.hora_fin ||
                    (timeToMinutes(block.hora_inicio) - timeToMinutes(schedule.hora_inicio)) % 60 !== 0
                )
            ) {
                await connection.rollback();
                return res.status(409).json({
                    mensaje: 'Las horas seleccionadas deben estar dentro de tu horario semanal.'
                });
            }
        }

        const createdBlocks = [];
        for (const block of blocks) {
            const startDateTime = `${block.fecha} ${block.hora_inicio}:00`;
            const endDateTime = `${block.fecha} ${block.hora_fin}:00`;
            const [existingBlocks] = await connection.execute(
                `SELECT id_bloqueo FROM bloqueos_horarios
                WHERE id_empleado = ? AND fecha = ?
                    AND hora_inicio < ? AND hora_fin > ?
                LIMIT 1 FOR UPDATE`,
                [employeeId, block.fecha, block.hora_fin, block.hora_inicio]
            );
            if (existingBlocks.length) {
                await connection.rollback();
                return res.status(409).json({
                    mensaje: 'Una de las horas seleccionadas ya está bloqueada.'
                });
            }

            const [appointments] = await connection.execute(
                `SELECT id_cita FROM citas
                WHERE id_empleado = ? AND estado <> 'CANCELADA'
                    AND fecha_hora < ?
                    AND DATE_ADD(fecha_hora, INTERVAL duracion_minutos MINUTE) > ?
                LIMIT 1 FOR UPDATE`,
                [employeeId, endDateTime, startDateTime]
            );
            if (appointments.length) {
                await connection.rollback();
                return res.status(409).json({
                    mensaje: 'Una de las horas seleccionadas se cruza con una cita reservada.'
                });
            }

            const [result] = await connection.execute(
                `INSERT INTO bloqueos_horarios
                    (id_empleado, fecha, hora_inicio, hora_fin)
                VALUES (?, ?, ?, ?)`,
                [employeeId, block.fecha, block.hora_inicio, block.hora_fin]
            );
            createdBlocks.push({ id_bloqueo: result.insertId, ...block });
        }
        await connection.commit();
        if (!hourlySelection) {
            return res.status(201).json({
                ...createdBlocks[0],
                mensaje: 'Intervalo bloqueado correctamente.'
            });
        }
        res.status(201).json({
            bloqueos: createdBlocks,
            mensaje: `Se bloquearon ${createdBlocks.length} hora${createdBlocks.length === 1 ? '' : 's'} correctamente.`
        });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al bloquear el horario del barbero:', error);
        if (error.code === 'ER_NO_SUCH_TABLE') {
            return res.status(503).json({
                mensaje: 'La base de datos aún no está preparada para los bloqueos. Ejecuta la migración 011_barber_schedule_blocks.sql.'
            });
        }
        res.status(500).json({ mensaje: 'No se pudo bloquear el intervalo.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.delete('/bloqueos/:id', async (req, res) => {
    const blockId = Number(req.params.id);
    if (!Number.isInteger(blockId) || blockId <= 0) {
        return res.status(400).json({ mensaje: 'El bloqueo seleccionado no es válido.' });
    }

    try {
        const employee = await findActiveEmployee(req.usuario.id_usuario, db);
        if (!employee) {
            return res.status(404).json({ mensaje: 'No hay un perfil activo asociado a esta cuenta.' });
        }
        const [result] = await db.execute(
            `DELETE FROM bloqueos_horarios
            WHERE id_bloqueo = ? AND id_empleado = ?`,
            [blockId, employee.id_empleado]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ mensaje: 'El bloqueo ya no existe.' });
        }
        res.json({ mensaje: 'Bloqueo eliminado correctamente.' });
    } catch (error) {
        console.error('Error al eliminar un bloqueo del barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo eliminar el bloqueo.' });
    }
});

router.patch('/me/descripcion', async (req, res) => {
    const descripcion = typeof req.body?.descripcion === 'string'
        ? req.body.descripcion.trim()
        : null;
    if (descripcion === null || Array.from(descripcion).length > 500) {
        return res.status(400).json({
            mensaje: 'La descripción debe tener como máximo 500 caracteres.'
        });
    }

    try {
        const employee = await findActiveEmployee(req.usuario.id_usuario, db);
        if (!employee) {
            return res.status(404).json({ mensaje: 'No hay un perfil activo asociado a esta cuenta.' });
        }
        await db.execute(
            `UPDATE empleados
            SET descripcion = ?
            WHERE id_empleado = ? AND id_usuario = ? AND activo = 1`,
            [descripcion, employee.id_empleado, req.usuario.id_usuario]
        );
        res.json({
            descripcion,
            mensaje: 'Descripción pública actualizada.'
        });
    } catch (error) {
        console.error('Error al actualizar la descripción del barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo actualizar la descripción.' });
    }
});

router.patch('/me/foto', (req, res, next) => {
    upload.single('foto')(req, res, (error) => {
        if (error) {
            const message = error instanceof multer.MulterError
                ? error.code === 'LIMIT_FILE_SIZE'
                    ? 'La imagen no puede superar los 5 MB.'
                    : 'No se pudo procesar la imagen.'
                : error.message;

            return res.status(400).json({ mensaje: message });
        }

        next();
    });
}, async (req, res) => {
    if (!req.file) {
        return res.status(400).json({
            mensaje: 'Debes seleccionar una fotografía.'
        });
    }

    try {
        const employee = await findActiveEmployee(
            req.usuario.id_usuario,
            db
        );

        if (!employee) {
            return res.status(404).json({
                mensaje: 'No hay un perfil activo asociado a esta cuenta.'
            });
        }

        const imageUrl = await new Promise((resolve, reject) => {
            const stream = cloudinary.uploader.upload_stream(
                {
                    folder: 'cuts-barber/barberos',
                    resource_type: 'image'
                },
                (error, result) => {
                    if (error) return reject(error);
                    resolve(result.secure_url);
                }
            );

            stream.end(req.file.buffer);
        });

        await db.execute(
            `UPDATE empleados
            SET foto_url = ?
            WHERE id_empleado = ? AND id_usuario = ? AND activo = 1`,
            [
                imageUrl,
                employee.id_empleado,
                req.usuario.id_usuario
            ]
        );

        res.json({
            foto_url: imageUrl,
            mensaje: 'Fotografía actualizada correctamente.'
        });

    } catch (error) {
        console.error('Error al actualizar la fotografía del barbero:', error);

        res.status(500).json({
            mensaje: 'No se pudo actualizar la fotografía.'
        });
    }
});

router.get('/citas', async (req, res) => {
    try {
        const employee = await findActiveEmployee(req.usuario.id_usuario, db);
        if (!employee) {
            return res.status(404).json({ mensaje: 'No hay un perfil activo asociado a esta cuenta.' });
        }
        const [appointments] = await db.execute(
            `SELECT c.id_cita,
                DATE_FORMAT(c.fecha_hora, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_hora,
                c.duracion_minutos, c.estado,
                u.nombre AS cliente, u.telefono AS telefono_cliente,
                s.nombre AS servicio
            FROM citas c
            INNER JOIN usuarios u ON u.id_usuario = c.id_usuario
            INNER JOIN servicios s ON s.id_servicio = c.id_servicio
            WHERE c.id_empleado = ?
            ORDER BY c.fecha_hora`,
            [employee.id_empleado]
        );
        res.json(appointments);
    } catch (error) {
        console.error('Error al consultar las citas del barbero:', error);
        res.status(500).json({ mensaje: 'No se pudieron consultar las citas del barbero.' });
    }
});

router.put('/horario', async (req, res) => {
    const schedules = validSchedule(req.body?.horarios);
    if (!schedules) {
        return res.status(400).json({
            mensaje: 'Revisa los días y horas. Cada día puede tener un único bloque entre 00:00 y 23:59.'
        });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [employees] = await connection.execute(
            `SELECT id_empleado FROM empleados
            WHERE id_usuario = ? AND activo = 1
            LIMIT 1 FOR UPDATE`,
            [req.usuario.id_usuario]
        );
        if (!employees.length) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'No hay un perfil activo asociado a esta cuenta.' });
        }

        const employeeId = employees[0].id_empleado;
        await connection.execute(
            'DELETE FROM horarios_empleados WHERE id_empleado = ?',
            [employeeId]
        );
        for (const schedule of schedules) {
            await connection.execute(
                `INSERT INTO horarios_empleados
                    (id_empleado, dia_semana, hora_inicio, hora_fin)
                VALUES (?, ?, ?, ?)`,
                [
                    employeeId,
                    schedule.dia_semana,
                    `${schedule.hora_inicio}:00`,
                    `${schedule.hora_fin}:00`
                ]
            );
        }
        await connection.commit();
        res.json({ mensaje: 'Horario semanal guardado.' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al guardar el horario del barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo guardar el horario.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

router.patch('/citas/:id/estado', async (req, res) => {
    const appointmentId = Number(req.params.id);
    const state = typeof req.body?.estado === 'string' ? req.body.estado.toUpperCase() : '';
    if (!Number.isInteger(appointmentId) || appointmentId <= 0 ||
        !['CONFIRMADA', 'COMPLETADA', 'CANCELADA'].includes(state)) {
        return res.status(400).json({ mensaje: 'La cita o el estado no son válidos.' });
    }

    let connection;
    try {
        const employee = await findActiveEmployee(req.usuario.id_usuario, db);
        if (!employee) {
            return res.status(404).json({ mensaje: 'No hay un perfil activo asociado a esta cuenta.' });
        }
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [existing] = await connection.execute(
            'SELECT estado FROM citas WHERE id_cita = ? AND id_empleado = ? FOR UPDATE',
            [appointmentId, employee.id_empleado]
        );
        if (!existing.length) {
            await connection.rollback();
            return res.status(404).json({ mensaje: 'La cita no existe en tu agenda.' });
        }
        const allowedTransitions = {
            PENDIENTE: ['CONFIRMADA', 'CANCELADA'],
            CONFIRMADA: ['COMPLETADA', 'CANCELADA']
        };
        if (!allowedTransitions[existing[0].estado]?.includes(state)) {
            await connection.rollback();
            return res.status(409).json({
                mensaje: 'No se puede cambiar la cita desde su estado actual.'
            });
        }
        const [result] = await connection.execute(
            `UPDATE citas SET estado = ?
            WHERE id_cita = ? AND id_empleado = ? AND estado = ?`,
            [state, appointmentId, employee.id_empleado, existing[0].estado]
        );
        if (result.affectedRows === 0) {
            await connection.rollback();
            return res.status(409).json({
                mensaje: 'La cita cambió mientras se actualizaba. Recarga la agenda e inténtalo de nuevo.'
            });
        }
        if (state === 'COMPLETADA') {
            await finalizeCompletedAppointment(connection, appointmentId);
        }
        await connection.commit();
        res.json({
            mensaje: state === 'COMPLETADA'
                ? 'Cita completada y retirada de la agenda. El cliente podrá calificar el servicio.'
                : 'Estado de la cita actualizado.'
        });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al cambiar el estado de la cita del barbero:', error);
        res.status(500).json({ mensaje: 'No se pudo actualizar la cita.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

module.exports = router;
