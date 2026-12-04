const express = require('express');
const router = express.Router();
const db = require('../config/db');
// Consultar los barberos activos para la página pública.
router.get('/', async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT e.id_empleado, e.nombre, e.foto_url, e.descripcion,
                es.id_servicio, s.nombre AS servicio, s.precio, s.duracion_minutos
            FROM empleados e
            LEFT JOIN empleado_servicios es ON es.id_empleado = e.id_empleado
            LEFT JOIN servicios s
                ON s.id_servicio = es.id_servicio AND s.activo = 1
            WHERE e.activo = 1
            ORDER BY e.id_empleado, s.nombre`
        );

        const employeesById = new Map();
        rows.forEach(({
            id_empleado,
            nombre,
            foto_url,
            descripcion,
            id_servicio,
            servicio,
            precio,
            duracion_minutos
        }) => {
            if (!employeesById.has(id_empleado)) {
                employeesById.set(id_empleado, {
                    id_empleado,
                    nombre,
                    foto_url,
                    descripcion,
                    id_servicios: [],
                    servicios: []
                });
            }
            if (id_servicio && servicio) {
                employeesById.get(id_empleado).id_servicios.push(id_servicio);
                employeesById.get(id_empleado).servicios.push({
                    id_servicio,
                    nombre: servicio,
                    precio,
                    duracion_minutos
                });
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