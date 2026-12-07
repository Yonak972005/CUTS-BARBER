
const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { autenticar } = require('../middleware/autenticacion');
const {
    AgendaValidationError,
    assertSlotAvailable,
    getAvailableSlots,
    parseDateTime
} = require('../servicios/agenda');

function validId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

router.get('/disponibilidad', async (req, res) => {
    const idServicio = validId(req.query.servicioId);
    const idEmpleado = validId(req.query.barberoId);
    if (!idServicio || !idEmpleado) {
        return res.status(400).json({ mensaje: 'Selecciona un servicio y un barbero válidos.' });
    }

    try {
        const availability = await getAvailableSlots(db, {
            id_servicio: idServicio,
            id_empleado: idEmpleado,
            fecha: req.query.fecha
        });
        res.json(availability);
    } catch (error) {
        if (error instanceof AgendaValidationError) {
            return res.status(400).json({ mensaje: error.message });
        }
        console.error('Error al consultar disponibilidad:', error);
        res.status(500).json({ mensaje: 'No se pudo consultar la disponibilidad.' });
    }
});

router.use(autenticar);

router.get('/', async (req, res) => {
    try {
        let rows;
        if (req.usuario.rol === 'BARBERO') {
            [rows] = await db.execute(
                `SELECT c.id_cita, c.id_usuario, c.id_empleado, c.id_servicio,
                    DATE_FORMAT(c.fecha_hora, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_hora,
                    c.estado, c.duracion_minutos
                FROM citas c
                INNER JOIN empleados e ON e.id_empleado = c.id_empleado
                WHERE e.id_usuario = ? AND e.activo = 1`,
                [req.usuario.id_usuario]
            );
        } else if (['SUPERADMIN', 'ADMIN'].includes(req.usuario.rol)) {
            [rows] = await db.query(
                `SELECT id_cita, id_usuario, id_empleado, id_servicio,
                    DATE_FORMAT(fecha_hora, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_hora,
                    estado, duracion_minutos
                FROM citas`
            );
        } else {
            [rows] = await db.execute(
                `SELECT id_cita, id_usuario, id_empleado, id_servicio,
                    DATE_FORMAT(fecha_hora, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_hora,
                    estado, duracion_minutos
                FROM citas WHERE id_usuario = ?`,
                [req.usuario.id_usuario]
            );
        }

        res.json(rows);

    } catch (error) {
        console.error('Error al obtener citas:', error);

        res.status(500).json({
            mensaje: 'Error al obtener citas'
        });
    }
});

router.get('/recordatorios', async (req, res) => {
    if (req.usuario.rol !== 'CLIENTE') {
        return res.status(403).json({ mensaje: 'Solo los clientes pueden consultar recordatorios.' });
    }

    try {
        const [appointments] = await db.execute(
            `SELECT c.id_cita, s.nombre AS servicio,
                DATE_FORMAT(c.fecha_hora, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_hora
            FROM citas c
            INNER JOIN servicios s ON s.id_servicio = c.id_servicio
            WHERE c.id_usuario = ?
                AND c.estado IN ('PENDIENTE', 'CONFIRMADA')
                AND c.fecha_hora BETWEEN
                    DATE_ADD(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), INTERVAL 177 MINUTE)
                    AND DATE_ADD(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), INTERVAL 180 MINUTE)
            ORDER BY c.fecha_hora`,
            [req.usuario.id_usuario]
        );
        res.json(appointments);
    } catch (error) {
        console.error('Error al consultar recordatorios de citas:', error);
        res.status(500).json({ mensaje: 'No se pudieron consultar los recordatorios.' });
    }
});

router.post('/', async (req, res) => {
    if (req.usuario.rol !== 'CLIENTE') {
        return res.status(403).json({ mensaje: 'Solo los clientes pueden reservar una cita.' });
    }

    const idServicio = validId(req.body?.id_servicio);
    const idEmpleado = validId(req.body?.id_empleado);
    const start = parseDateTime(req.body?.fecha_hora);
    if (!idServicio || !idEmpleado || !start) {
        return res.status(400).json({ mensaje: 'Selecciona un servicio, barbero y horario válidos.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [employees] = await connection.execute(
            'SELECT id_empleado FROM empleados WHERE id_empleado = ? AND activo = 1 FOR UPDATE',
            [idEmpleado]
        );
        if (!employees.length) {
            await connection.rollback();
            return res.status(400).json({ mensaje: 'El barbero ya no está disponible.' });
        }

        const [customers] = await connection.execute(
            'SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND id_rol = 4 AND estado = 1',
            [req.usuario.id_usuario]
        );
        if (!customers.length) {
            await connection.rollback();
            return res.status(403).json({ mensaje: 'La cuenta no puede reservar citas.' });
        }

        const duration = await assertSlotAvailable(connection, {
            id_servicio: idServicio,
            id_empleado: idEmpleado,
            fecha_hora: start.value
        });
        const [result] = await connection.execute(
            `INSERT INTO citas
                (id_usuario, id_servicio, id_empleado, fecha_hora, duracion_minutos, estado)
            VALUES (?, ?, ?, ?, ?, 'PENDIENTE')`,
            [
                req.usuario.id_usuario,
                idServicio,
                idEmpleado,
                `${start.value.replace('T', ' ')}:00`,
                duration
            ]
        );
        await connection.commit();
        res.status(201).json({ id: result.insertId, mensaje: 'Cita reservada correctamente.' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        if (error instanceof AgendaValidationError) {
            return res.status(409).json({ mensaje: error.message });
        }
        console.error('Error al reservar la cita:', error);
        res.status(500).json({ mensaje: 'No se pudo reservar la cita.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

module.exports = router;
