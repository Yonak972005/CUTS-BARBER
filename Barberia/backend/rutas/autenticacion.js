
const express = require('express');
const router = express.Router();

const db = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { rateLimit } = require('express-rate-limit');
const { autenticar } = require('../middleware/autenticacion');

const passwordRecoveryLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        mensaje: 'Demasiadas solicitudes. Intenta de nuevo en unos minutos.'
    }
});

const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        mensaje: 'Demasiados intentos. Intenta de nuevo en unos minutos.'
    }
});

const accountReactivationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        mensaje: 'Demasiadas solicitudes de reactivación. Intenta de nuevo en unos minutos.'
    }
});

const passwordRecoveryMessage =
    'Si el correo está registrado, recibirás instrucciones para recuperar tu contraseña.';

const passwordPolicyMessage =
    'La contraseña debe tener entre 8 y 72 caracteres e incluir mayúscula, minúscula, número y carácter especial.';

function isSecurePassword(password) {
    return typeof password === 'string' &&
        Array.from(password).length >= 8 &&
        Buffer.byteLength(password, 'utf8') <= 72 &&
        /\p{Ll}/u.test(password) &&
        /\p{Lu}/u.test(password) &&
        /\p{N}/u.test(password) &&
        /[^\p{L}\p{N}\s]/u.test(password);
}

function createMailConfiguration() {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT);
    const user = process.env.SMTP_USER;
    const password = process.env.SMTP_PASSWORD;
    const from = process.env.SMTP_FROM;
    const frontendUrl = new URL(
        process.env.FRONTEND_URL ||
        'http://127.0.0.1:5500/Barberia/Fronted/index.html'
    );

    if (
        !host ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535 ||
        !user ||
        !password ||
        !from ||
        !['http:', 'https:'].includes(frontendUrl.protocol)
    ) {
        throw new Error('La configuración de SMTP o FRONTEND_URL está incompleta.');
    }

    return {
        from,
        frontendUrl,
        transporter: nodemailer.createTransport({
            host,
            port,
            secure: process.env.SMTP_SECURE === 'true',
            auth: { user, pass: password }
        })
    };
}

// ==========================================
// REGISTRO DE USUARIOS
// ==========================================

router.post('/registro', async (req, res) => {
    try {
        // 1. Recibir los datos
        const { nombre, password } = req.body;
        const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
        const telefono = typeof req.body.telefono === 'string' ? req.body.telefono.trim() : '';

        if (!process.env.JWT_SECRET) {
            console.error('JWT_SECRET no está configurado');
            return res.status(500).json({
                mensaje: 'Error de configuración del servidor'
            });
        }

        // 2. Validar datos obligatorios
        if (!nombre || !password) {
            return res.status(400).json({
                mensaje: 'El nombre y la contraseña son obligatorios'
            });
        }

        if (!isSecurePassword(password)) {
            return res.status(400).json({ mensaje: passwordPolicyMessage });
        }

        // 3. Comprobar que estén ambos datos de contacto
        if (!email || !telefono) {
            return res.status(400).json({
                mensaje: 'El correo y el teléfono son obligatorios'
            });
        }

        // 4. Buscar usuarios duplicados
        const [usuarioExistente] = await db.execute(
            `SELECT id_usuario
            FROM usuarios
            WHERE (telefono = ? AND ? IS NOT NULL)
                OR (email = ? AND ? IS NOT NULL)`,
            [
                telefono || null,
                telefono || null,
                email || null,
                email || null
            ]
        );

        if (usuarioExistente.length > 0) {
            return res.status(409).json({
                mensaje: 'El teléfono o correo ya están registrados'
            });
        }

        // 5. Buscar el rol CLIENTE
        const [roles] = await db.execute(
            'SELECT id_rol FROM roles WHERE nombre = ?',
            ['CLIENTE']
        );

        if (roles.length === 0) {
            return res.status(500).json({
                mensaje: 'No se encontró el rol CLIENTE'
            });
        }

        const id_rol = roles[0].id_rol;

        // 6. Generar hash de la contraseña
        const password_hash = await bcrypt.hash(password, 10);

        // 7. Insertar el usuario
        const [resultado] = await db.execute(
            `INSERT INTO usuarios
            (nombre, telefono, email, password_hash, id_rol)
            VALUES (?, ?, ?, ?, ?)`,
            [
                nombre,
                telefono || null,
                email || null,
                password_hash,
                id_rol
            ]
        );

        const usuario = {
            id_usuario: resultado.insertId,
            nombre,
            telefono,
            email,
            id_rol
        };
        const token = jwt.sign(
            {
                id_usuario: usuario.id_usuario,
                id_rol: usuario.id_rol
            },
            process.env.JWT_SECRET,
            { expiresIn: '2h' }
        );

        // 8. Responder con la sesión iniciada
        res.status(201).json({
            mensaje: 'Cuenta creada. Ya puedes reservar tu cita.',
            token,
            usuario: {
                ...usuario
            }
        });

    } catch (error) {
        console.error('Error al registrar usuario:', error);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensaje: 'El teléfono o correo ya están registrados'
            });
        }

        res.status(500).json({
            mensaje: 'Error interno al registrar el usuario'
        });
    }
});


// ==========================================
// LOGIN DE USUARIOS
// ==========================================

router.post('/login', async (req, res) => {
    try {
        // 1. Recibir los datos
        const { identificador, password } = req.body;

        // 2. Validar datos obligatorios
        if (!identificador || !password) {
            return res.status(400).json({
                mensaje: 'El correo o teléfono y la contraseña son obligatorios'
            });
        }

        // 3. Buscar usuario por correo o teléfono
        const [usuarios] = await db.execute(
            `SELECT
                id_usuario,
                nombre,
                email,
                telefono,
                password_hash,
                id_rol,
                estado
            FROM usuarios
            WHERE email = ? OR telefono = ?
            LIMIT 1`,
            [identificador, identificador]
        );

        // 4. Comprobar que exista
        if (usuarios.length === 0) {
            return res.status(401).json({
                mensaje: 'Credenciales incorrectas'
            });
        }

        const usuario = usuarios[0];

        // 5. Comprobar que esté activo
        if (Number(usuario.estado) !== 1) {
            return res.status(403).json({
                mensaje: 'Esta cuenta se encuentra desactivada'
            });
        }

        // 6. Verificar contraseña
        const passwordCorrecta = await bcrypt.compare(
            password,
            usuario.password_hash
        );

        if (!passwordCorrecta) {
            return res.status(401).json({
                mensaje: 'Credenciales incorrectas'
            });
        }

        // 7. Verificar configuración JWT
        if (!process.env.JWT_SECRET) {
            console.error('JWT_SECRET no está configurado');

            return res.status(500).json({
                mensaje: 'Error de configuración del servidor'
            });
        }

        // 8. Generar token
        const token = jwt.sign(
            {
                id_usuario: usuario.id_usuario,
                id_rol: usuario.id_rol
            },
            process.env.JWT_SECRET,
            {
                expiresIn: '2h'
            }
        );

        // 9. Responder con el token y datos del usuario
        res.status(200).json({
            mensaje: 'Inicio de sesión exitoso',
            token,
            usuario: {
                id_usuario: usuario.id_usuario,
                nombre: usuario.nombre,
                email: usuario.email,
                telefono: usuario.telefono,
                id_rol: usuario.id_rol
            }
        });

    } catch (error) {
        console.error('Error al iniciar sesión:', error);

        res.status(500).json({
            mensaje: 'Error interno al iniciar sesión'
        });
    }
});

// ==========================================
// RECUPERAR CONTRASEÑA
// ==========================================

router.post('/recuperar', passwordRecoveryLimiter, async (req, res) => {
    const email = typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';

    if (
        !email ||
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
        return res.status(400).json({
            mensaje: 'Ingresa un correo electrónico válido.'
        });
    }

    let mailConfiguration;
    try {
        mailConfiguration = createMailConfiguration();
    } catch (error) {
        console.error('Configuración SMTP incompleta:', error);
        return res.status(503).json({
            mensaje: 'La recuperación por correo no está configurada en el servidor.'
        });
    }

    try {
        const [usuarios] = await db.execute(
            `SELECT id_usuario, email
            FROM usuarios
            WHERE email = ? AND estado = 1
            LIMIT 1`,
            [email]
        );

        if (usuarios.length === 0) {
            return res.status(200).json({ mensaje: passwordRecoveryMessage });
        }

        const usuario = usuarios[0];
        const token = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const resetUrl = new URL(mailConfiguration.frontendUrl);
        resetUrl.searchParams.set('restablecer', token);

        await db.execute(
            `INSERT INTO password_reset_tokens
                (id_usuario, token_hash, expires_at)
            VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))
            ON DUPLICATE KEY UPDATE
                token_hash = VALUES(token_hash),
                expires_at = VALUES(expires_at),
                created_at = CURRENT_TIMESTAMP`,
            [usuario.id_usuario, tokenHash]
        );

        try {
            await mailConfiguration.transporter.sendMail({
                from: mailConfiguration.from,
                to: usuario.email,
                subject: 'Recupera tu contraseña | Cuts Barber',
                text: [
                    'Recibimos una solicitud para restablecer la contraseña de tu cuenta de Cuts Barber.',
                    '',
                    `Abre este enlace antes de 15 minutos: ${resetUrl.toString()}`,
                    '',
                    'Si no solicitaste este cambio, puedes ignorar este mensaje.'
                ].join('\n')
            });
        } catch (error) {
            console.error('Error al enviar el correo de recuperación:', error);

            try {
                await db.execute(
                    `DELETE FROM password_reset_tokens
                    WHERE id_usuario = ? AND token_hash = ?`,
                    [usuario.id_usuario, tokenHash]
                );
            } catch (cleanupError) {
                console.error('No se pudo limpiar el token de recuperación:', cleanupError);
            }

            return res.status(502).json({
                mensaje: 'No se pudo enviar el correo de recuperación. Intenta de nuevo más tarde.'
            });
        }

        return res.status(200).json({ mensaje: passwordRecoveryMessage });
    } catch (error) {
        console.error('Error al solicitar recuperación de contraseña:', error);
        return res.status(500).json({
            mensaje: 'No se pudo procesar la solicitud de recuperación.'
        });
    }
});

// ==========================================
// REACTIVAR CUENTA
// ==========================================

router.post('/reactivacion/solicitar', accountReactivationLimiter, async (req, res) => {
    const identificador = typeof req.body?.identificador === 'string'
        ? req.body.identificador.trim()
        : '';
    const password = typeof req.body?.password === 'string'
        ? req.body.password
        : '';

    if (!identificador || !password) {
        return res.status(400).json({
            mensaje: 'Ingresa tu correo o teléfono y contraseña.'
        });
    }

    try {
        const [usuarios] = await db.execute(
            `SELECT id_usuario, email, password_hash, estado, suspendido_por_admin
            FROM usuarios
            WHERE email = ? OR telefono = ?
            LIMIT 1`,
            [identificador, identificador]
        );

        if (
            usuarios.length === 0 ||
            !(await bcrypt.compare(password, usuarios[0].password_hash))
        ) {
            return res.status(401).json({
                mensaje: 'El correo, teléfono o contraseña no son correctos.'
            });
        }

        const usuario = usuarios[0];
        if (Number(usuario.estado) === 1) {
            return res.status(409).json({
                mensaje: 'La cuenta ya está activa. Puedes iniciar sesión.'
            });
        }

        if (Number(usuario.suspendido_por_admin) === 1) {
            return res.status(403).json({
                mensaje: 'El administrador suspendió esta cuenta. Debes contactarlo para solicitar la reactivación.'
            });
        }

        if (!usuario.email) {
            return res.status(400).json({
                mensaje: 'La cuenta no tiene un correo registrado para verificar la reactivación.'
            });
        }

        let mailConfiguration;
        try {
            mailConfiguration = createMailConfiguration();
        } catch (error) {
            console.error('Configuración SMTP incompleta:', error);
            return res.status(503).json({
                mensaje: 'La reactivación por correo no está configurada en el servidor.'
            });
        }
        const token = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const reactivationUrl = new URL(mailConfiguration.frontendUrl);
        reactivationUrl.searchParams.set('reactivar', token);

        await db.execute(
            `INSERT INTO account_reactivation_tokens
                (id_usuario, token_hash, expires_at)
            VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))
            ON DUPLICATE KEY UPDATE
                token_hash = VALUES(token_hash),
                expires_at = VALUES(expires_at),
                created_at = CURRENT_TIMESTAMP`,
            [usuario.id_usuario, tokenHash]
        );

        try {
            await mailConfiguration.transporter.sendMail({
                from: mailConfiguration.from,
                to: usuario.email,
                subject: 'Reactiva tu cuenta | Cuts Barber',
                text: [
                    'Recibimos una solicitud para reactivar tu cuenta de Cuts Barber.',
                    '',
                    `Confirma la reactivación en los próximos 15 minutos: ${reactivationUrl.toString()}`,
                    '',
                    'Si no solicitaste esta acción, ignora este mensaje.'
                ].join('\n')
            });
        } catch (error) {
            console.error('Error al enviar el correo de reactivación:', error);

            try {
                await db.execute(
                    `DELETE FROM account_reactivation_tokens
                    WHERE id_usuario = ? AND token_hash = ?`,
                    [usuario.id_usuario, tokenHash]
                );
            } catch (cleanupError) {
                console.error('No se pudo limpiar el token de reactivación:', cleanupError);
            }

            return res.status(502).json({
                mensaje: 'No se pudo enviar el correo de reactivación. Intenta de nuevo más tarde.'
            });
        }

        return res.status(200).json({
            mensaje: 'Te enviamos un enlace de reactivación al correo registrado. El enlace vence en 15 minutos.'
        });
    } catch (error) {
        console.error('Error al solicitar la reactivación de la cuenta:', error);
        return res.status(500).json({
            mensaje: 'No se pudo procesar la solicitud de reactivación.'
        });
    }
});

router.post('/reactivacion/confirmar', accountReactivationLimiter, async (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';

    if (!/^[a-f0-9]{64}$/i.test(token)) {
        return res.status(400).json({
            mensaje: 'El enlace de reactivación no es válido o expiró.'
        });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    let connection;
    let transactionStarted = false;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [tokens] = await connection.execute(
            `SELECT id_usuario
            FROM account_reactivation_tokens
            WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()
            FOR UPDATE`,
            [tokenHash]
        );

        if (tokens.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                mensaje: 'El enlace de reactivación no es válido o expiró.'
            });
        }

        const [result] = await connection.execute(
            `UPDATE usuarios SET estado = 1
            WHERE id_usuario = ? AND estado = 0 AND suspendido_por_admin = 0`,
            [tokens[0].id_usuario]
        );

        await connection.execute(
            'DELETE FROM account_reactivation_tokens WHERE id_usuario = ?',
            [tokens[0].id_usuario]
        );
        await connection.commit();
        transactionStarted = false;

        if (result.affectedRows === 0) {
            return res.status(409).json({
                mensaje: 'La cuenta ya estaba activa o no se pudo reactivar.'
            });
        }

        return res.status(200).json({
            mensaje: 'Tu cuenta fue reactivada. Ya puedes iniciar sesión.'
        });
    } catch (error) {
        if (connection && transactionStarted) {
            await connection.rollback();
        }
        console.error('Error al confirmar la reactivación de la cuenta:', error);
        return res.status(500).json({
            mensaje: 'No se pudo reactivar la cuenta.'
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ==========================================
// ELIMINAR CUENTA
// ==========================================

router.delete('/cuenta', autenticar, async (req, res) => {
    const password = typeof req.body?.password === 'string'
        ? req.body.password
        : '';

    if (!password) {
        return res.status(400).json({
            mensaje: 'Debes ingresar tu contraseña para eliminar la cuenta.'
        });
    }

    try {
        const [usuarios] = await db.execute(
            `SELECT id_usuario, password_hash
            FROM usuarios
            WHERE id_usuario = ? AND estado = 1
            LIMIT 1`,
            [req.usuario.id_usuario]
        );

        if (usuarios.length === 0) {
            return res.status(404).json({
                mensaje: 'La cuenta no existe o ya fue eliminada.'
            });
        }

        const passwordCorrecta = await bcrypt.compare(password, usuarios[0].password_hash);
        if (!passwordCorrecta) {
            return res.status(401).json({
                mensaje: 'La contraseña no es correcta.'
            });
        }

        await db.execute(
            'UPDATE usuarios SET estado = 0, suspendido_por_admin = 0 WHERE id_usuario = ?',
            [req.usuario.id_usuario]
        );
        await db.execute(
            'DELETE FROM password_reset_tokens WHERE id_usuario = ?',
            [req.usuario.id_usuario]
        );
        await db.execute(
            'DELETE FROM account_reactivation_tokens WHERE id_usuario = ?',
            [req.usuario.id_usuario]
        );

        return res.status(200).json({
            mensaje: 'Tu cuenta fue eliminada correctamente.'
        });
    } catch (error) {
        console.error('Error al eliminar la cuenta:', error);
        return res.status(500).json({
            mensaje: 'No se pudo eliminar la cuenta.'
        });
    }
});

// ==========================================
// ACTUALIZAR DATOS DE CONTACTO
// ==========================================

router.patch('/cuenta/contacto', autenticar, async (req, res) => {
    const body = req.body || {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const telefono = typeof body.telefono === 'string' ? body.telefono.trim() : '';
    const password = typeof body.password_actual === 'string' ? body.password_actual : '';

    if (
        !email ||
        email.length > 150 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !telefono ||
        telefono.length > 20 ||
        !password
    ) {
        return res.status(400).json({
            mensaje: 'Ingresa un correo, teléfono y contraseña actual válidos.'
        });
    }

    try {
        const [usuarios] = await db.execute(
            `SELECT id_usuario, nombre, email, telefono, password_hash, id_rol
            FROM usuarios
            WHERE id_usuario = ? AND estado = 1
            LIMIT 1`,
            [req.usuario.id_usuario]
        );

        if (usuarios.length === 0) {
            return res.status(404).json({
                mensaje: 'La cuenta no existe o está desactivada.'
            });
        }

        const usuario = usuarios[0];
        if (!(await bcrypt.compare(password, usuario.password_hash))) {
            return res.status(401).json({
                mensaje: 'La contraseña actual no es correcta.'
            });
        }

        const [duplicados] = await db.execute(
            `SELECT id_usuario
            FROM usuarios
            WHERE (email = ? OR telefono = ?) AND id_usuario <> ?
            LIMIT 1`,
            [email, telefono, req.usuario.id_usuario]
        );

        if (duplicados.length > 0) {
            return res.status(409).json({
                mensaje: 'Ese correo o teléfono ya está registrado.'
            });
        }

        await db.execute(
            'UPDATE usuarios SET email = ?, telefono = ? WHERE id_usuario = ?',
            [email, telefono, req.usuario.id_usuario]
        );

        return res.status(200).json({
            mensaje: 'Correo y teléfono actualizados correctamente.',
            usuario: {
                id_usuario: usuario.id_usuario,
                nombre: usuario.nombre,
                email,
                telefono,
                id_rol: usuario.id_rol
            }
        });
    } catch (error) {
        console.error('Error al actualizar los datos de contacto:', error);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensaje: 'Ese correo o teléfono ya está registrado.'
            });
        }
        return res.status(500).json({
            mensaje: 'No se pudieron actualizar los datos de contacto.'
        });
    }
});

// ==========================================
// CAMBIAR CONTRASEÑA
// ==========================================

router.patch('/cuenta/contrasena', autenticar, async (req, res) => {
    const body = req.body || {};
    const passwordActual = typeof body.password_actual === 'string'
        ? body.password_actual
        : '';
    const passwordNueva = typeof body.password_nueva === 'string'
        ? body.password_nueva
        : '';

    if (
        !passwordActual ||
        !isSecurePassword(passwordNueva)
    ) {
        return res.status(400).json({
            mensaje: passwordActual
                ? passwordPolicyMessage
                : 'Ingresa tu contraseña actual y una nueva contraseña válida.'
        });
    }

    let connection;
    let transactionStarted = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [usuarios] = await connection.execute(
            `SELECT password_hash
            FROM usuarios
            WHERE id_usuario = ? AND estado = 1
            FOR UPDATE`,
            [req.usuario.id_usuario]
        );

        if (usuarios.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({
                mensaje: 'La cuenta no existe o está desactivada.'
            });
        }

        if (!(await bcrypt.compare(passwordActual, usuarios[0].password_hash))) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(401).json({
                mensaje: 'La contraseña actual no es correcta.'
            });
        }

        if (await bcrypt.compare(passwordNueva, usuarios[0].password_hash)) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                mensaje: 'La nueva contraseña debe ser diferente a la actual.'
            });
        }

        const passwordHash = await bcrypt.hash(passwordNueva, 10);
        await connection.execute(
            'UPDATE usuarios SET password_hash = ? WHERE id_usuario = ?',
            [passwordHash, req.usuario.id_usuario]
        );
        await connection.execute(
            'DELETE FROM password_reset_tokens WHERE id_usuario = ?',
            [req.usuario.id_usuario]
        );
        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            mensaje: 'La contraseña se actualizó correctamente.'
        });
    } catch (error) {
        if (connection && transactionStarted) {
            await connection.rollback();
        }
        console.error('Error al cambiar la contraseña:', error);
        return res.status(500).json({
            mensaje: 'No se pudo cambiar la contraseña.'
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ==========================================
// RESTABLECER CONTRASEÑA
// ==========================================

router.post('/restablecer', passwordResetLimiter, async (req, res) => {
    const body = req.body || {};
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!/^[a-f0-9]{64}$/i.test(token)) {
        return res.status(400).json({
            mensaje: 'El enlace de recuperación no es válido o expiró.'
        });
    }

    if (!isSecurePassword(password)) {
        return res.status(400).json({ mensaje: passwordPolicyMessage });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    let connection;
    let transactionStarted = false;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [tokens] = await connection.execute(
            `SELECT id_usuario
            FROM password_reset_tokens
            WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()
            FOR UPDATE`,
            [tokenHash]
        );

        if (tokens.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                mensaje: 'El enlace de recuperación no es válido o expiró.'
            });
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const [resultado] = await connection.execute(
            `UPDATE usuarios
            SET password_hash = ?
            WHERE id_usuario = ? AND estado = 1`,
            [passwordHash, tokens[0].id_usuario]
        );

        if (resultado.affectedRows !== 1) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                mensaje: 'El enlace de recuperación no es válido o expiró.'
            });
        }

        await connection.execute(
            'DELETE FROM password_reset_tokens WHERE id_usuario = ?',
            [tokens[0].id_usuario]
        );
        await connection.commit();
        transactionStarted = false;

        return res.status(200).json({
            mensaje: 'Contraseña actualizada. Ya puedes iniciar sesión.'
        });
    } catch (error) {
        if (connection && transactionStarted) {
            await connection.rollback();
        }
        console.error('Error al restablecer la contraseña:', error);
        return res.status(500).json({
            mensaje: 'No se pudo restablecer la contraseña.'
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});


// ==========================================
// EXPORTAR RUTAS
// ==========================================

module.exports = router;
