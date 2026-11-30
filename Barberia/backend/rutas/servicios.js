const express = require('express');
const router = express.Router();

// Importar el pool de conexiones
const pool = require('../config/db');

// Consultar todos los servicios
router.get('/', async (req, res) => {
    try {
        const [rows] = await pool.query(
            'SELECT * FROM servicios'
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