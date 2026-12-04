const express = require('express');
const router = express.Router();
const db = require('../config/db');
// Consultar los barberos activos para la página pública.
router.get('/', async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT e.id_empleado, e.nombre, e.foto_url, es.id_servicio, s.nombre AS servicio
            FROM empleados e
            LEFT JOIN empleado_servicios es ON es.id_empleado = e.id_empleado
            LEFT JOIN servicios s
                ON s.id_servicio = es.id_servicio AND s.activo = 1
            WHERE e.activo = 1
            ORDER BY e.id_empleado, s.nombre`
        );

        const employeesById = new Map();
        rows.forEach(({ id_empleado, nombre, foto_url, id_servicio, servicio }) => {
            if (!employeesById.has(id_empleado)) {
                employeesById.set(id_empleado, {
                    id_empleado,
                    nombre,
                    foto_url,
                    id_servicios: [],
                    servicios: []
                });
            }
            if (id_servicio && servicio) {
                employeesById.get(id_empleado).id_servicios.push(id_servicio);
                employeesById.get(id_empleado).servicios.push(servicio);
            }
        });

        res.json([...employeesById.values()]);

    } catch (error) {
        console.error('Error al consultar los barberos:', error);
        res.status(500).json({
            mensaje: 'No se pudieron obtener los barberos.'
        });
    }
});

module.exports = router;