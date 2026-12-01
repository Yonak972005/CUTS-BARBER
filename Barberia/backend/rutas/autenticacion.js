
const express = require('express');
const router = express.Router();

const db = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// ==========================================
// REGISTRO DE USUARIOS
// ==========================================

router.post('/registro', async (req, res) => {
    try {
        // 1. Recibir los datos
        const { nombre, telefono, email, password } = req.body;

        // 2. Validar datos obligatorios
        if (!nombre || !password) {
            return res.status(400).json({
                mensaje: 'El nombre y la contraseña son obligatorios'
            });
        }

        // 3. Comprobar que exista un medio de contacto
        if (!telefono && !email) {
            return res.status(400).json({
                mensaje: 'Debes proporcionar un teléfono o un correo'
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

        // 8. Responder al registro
        res.status(201).json({
            mensaje: 'Usuario registrado correctamente',
            usuario: {
                id_usuario: resultado.insertId,
                nombre,
                telefono: telefono || null,
                email: email || null,
                id_rol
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
// EXPORTAR RUTAS
// ==========================================

module.exports = router;
