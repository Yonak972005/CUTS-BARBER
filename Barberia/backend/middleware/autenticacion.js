const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { passwordVersion } = require('../servicios/sesiones');

async function autenticar(req, res, next) {
    const authHeader = req.get('Authorization') || '';
    const match = /^Bearer\s+(\S+)$/i.exec(authHeader);

    if (!match) {
        return res.status(401).json({
            mensaje: 'Se requiere un token de acceso válido.'
        });
    }

    if (!process.env.JWT_SECRET) {
        console.error('JWT_SECRET no está configurado');
        return res.status(500).json({
            mensaje: 'Error de configuración del servidor.'
        });
    }

    let claims;
    try {
        claims = jwt.verify(match[1], process.env.JWT_SECRET, {
            algorithms: ['HS256']
        });
    } catch {
        return res.status(401).json({
            mensaje: 'El token de acceso no es válido o expiró.'
        });
    }

    if (!claims || typeof claims !== 'object' || !Number.isInteger(claims.id_usuario)) {
        return res.status(401).json({
            mensaje: 'El token de acceso no es válido o expiró.'
        });
    }

    try {
        const [usuarios] = await db.execute(
            `SELECT u.id_usuario, u.id_rol, u.estado, u.password_hash, r.nombre AS rol
            FROM usuarios u
            INNER JOIN roles r ON r.id_rol = u.id_rol
            WHERE u.id_usuario = ?
            LIMIT 1`,
            [claims.id_usuario]
        );

        if (usuarios.length === 0) {
            return res.status(401).json({
                mensaje: 'La cuenta asociada al token ya no existe.'
            });
        }

        const usuario = usuarios[0];
        if (typeof claims.password_version !== 'string' ||
            claims.password_version !== passwordVersion(usuario.password_hash)) {
            return res.status(401).json({
                mensaje: 'La sesión ya no es válida. Inicia sesión de nuevo.'
            });
        }
        if (Number(usuario.estado) !== 1) {
            return res.status(403).json({
                mensaje: 'La cuenta se encuentra desactivada.'
            });
        }

        req.usuario = {
            id_usuario: usuario.id_usuario,
            id_rol: usuario.id_rol,
            rol: usuario.rol
        };

        return next();
    } catch (error) {
        console.error('Error al validar el token de acceso:', error);
        return res.status(500).json({
            mensaje: 'No se pudo validar la sesión.'
        });
    }
}

function autorizarRoles(...rolesPermitidos) {
    return (req, res, next) => {
        if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
            return res.status(403).json({
                mensaje: 'No tienes permisos para acceder a este recurso.'
            });
        }

        return next();
    };
}

module.exports = { autenticar, autorizarRoles };
