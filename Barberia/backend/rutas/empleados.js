const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { autenticar, autorizarRoles } = require('../middleware/autenticacion');

router.use(autenticar, autorizarRoles('SUPERADMIN', 'ADMIN', 'BARBERO'));

// Obtener todos los empleados
router.get('/', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM empleados'
        );

        res.json(rows);

    } catch (error) {
        console.error('Error al obtener empleados:', error);
        res.status(500).json({
            mensaje: 'Error al obtener empleados'
        });
    }
});

module.exports = router;