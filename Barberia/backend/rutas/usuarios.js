const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { autenticar, autorizarRoles } = require('../middleware/autenticacion');

router.use(autenticar, autorizarRoles('SUPERADMIN', 'ADMIN'));

// Obtener todos los usuarios
router.get('/', async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT 
                id_usuario,
                nombre,
                telefono,
                email,
                estado,
                created_at,
                id_rol
            FROM usuarios`
        );

        res.json(rows);

    } catch (error) {
        console.error('Error al obtener usuarios:', error);
        res.status(500).json({
            mensaje: 'Error al obtener usuarios'
        });
    }
});

module.exports = router;