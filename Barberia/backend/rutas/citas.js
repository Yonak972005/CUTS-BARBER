
const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Obtener todas las citas
router.get('/', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM citas'
        );

        res.json(rows);

    } catch (error) {
        console.error('Error al obtener citas:', error);

        res.status(500).json({
            mensaje: 'Error al obtener citas'
        });
    }
});

module.exports = router;
