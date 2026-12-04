const express = require('express');
const router = express.Router();

// Importar el pool de conexiones
const pool = require('../config/db');

// Consultar los servicios disponibles para la página pública.
router.get('/', async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT id_servicio, nombre, precio, descripcion, duracion_minutos
            FROM servicios
            WHERE activo = 1
            ORDER BY id_servicio`
        );

        res.json(rows);

    } catch (error) {
        console.error('Error al consultar servicios:', error);

        res.status(500).json({
            mensaje: 'Error al obtener los servicios'
        });
    }
});

module.exports = router;