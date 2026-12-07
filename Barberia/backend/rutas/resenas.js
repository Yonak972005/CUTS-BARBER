const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { autenticar, autorizarRoles } = require('../middleware/autenticacion');

function validId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

router.get('/pendientes', autenticar, autorizarRoles('CLIENTE'), async (req, res) => {
    try {
        const [reviews] = await db.execute(
            `SELECT id_resena, cliente_nombre, barbero_nombre, servicio_nombre,
                DATE_FORMAT(fecha_corte, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_corte
            FROM resenas
            WHERE id_usuario = ? AND calificacion IS NULL AND omitida = 0
            ORDER BY fecha_corte`,
            [req.usuario.id_usuario]
        );
        res.json(reviews);
    } catch (error) {
        console.error('Error al consultar las reseñas pendientes:', error);
        res.status(500).json({ mensaje: 'No se pudieron consultar las reseñas pendientes.' });
    }
});

router.post('/:id/calificar', autenticar, autorizarRoles('CLIENTE'), async (req, res) => {
    const id = validId(req.params.id);
    const rating = req.body?.calificacion;
    const rawComment = req.body?.comentario;
    const comment = typeof req.body?.comentario === 'string'
        ? req.body.comentario.trim()
        : '';
    if (
        !id ||
        !Number.isInteger(rating) ||
        rating < 1 ||
        rating > 5 ||
        (rawComment !== undefined && typeof rawComment !== 'string') ||
        comment.length > 1000
    ) {
        return res.status(400).json({
            mensaje: 'Selecciona de 1 a 5 estrellas y escribe un comentario de hasta 1000 caracteres.'
        });
    }

    try {
        const [result] = await db.execute(
            `UPDATE resenas
            SET calificacion = ?, comentario = ?, omitida = 0
            WHERE id_resena = ? AND id_usuario = ?
                AND calificacion IS NULL AND omitida = 0`,
            [rating, comment || null, id, req.usuario.id_usuario]
        );
        if (result.affectedRows === 0) {
            const [existing] = await db.execute(
                'SELECT id_resena FROM resenas WHERE id_resena = ? AND id_usuario = ?',
                [id, req.usuario.id_usuario]
            );
            return res.status(existing.length ? 409 : 404).json({
                mensaje: existing.length
                    ? 'Esta reseña ya fue respondida.'
                    : 'La reseña no está disponible.'
            });
        }
        res.json({ mensaje: 'Gracias por calificar el servicio.' });
    } catch (error) {
        console.error('Error al guardar la reseña:', error);
        res.status(500).json({ mensaje: 'No se pudo guardar la reseña.' });
    }
});

router.patch('/:id/omitir', autenticar, autorizarRoles('CLIENTE'), async (req, res) => {
    const id = validId(req.params.id);
    if (!id) {
        return res.status(400).json({ mensaje: 'La reseña no es válida.' });
    }

    try {
        const [result] = await db.execute(
            `UPDATE resenas SET omitida = 1
            WHERE id_resena = ? AND id_usuario = ?
                AND calificacion IS NULL AND omitida = 0`,
            [id, req.usuario.id_usuario]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ mensaje: 'La reseña no está disponible.' });
        }
        res.json({ mensaje: 'Puedes calificar otro servicio más adelante.' });
    } catch (error) {
        console.error('Error al omitir la reseña:', error);
        res.status(500).json({ mensaje: 'No se pudo omitir la reseña.' });
    }
});

router.get('/admin', autenticar, autorizarRoles('ADMIN', 'SUPERADMIN'), async (req, res) => {
    try {
        const [[summary]] = await db.query(
            `SELECT COUNT(*) AS cantidad, ROUND(AVG(calificacion), 2) AS promedio
            FROM resenas WHERE calificacion IS NOT NULL`
        );
        const [reviews] = await db.query(
            `SELECT id_resena, cliente_nombre, barbero_nombre, servicio_nombre, calificacion,
                comentario,
                DATE_FORMAT(fecha_corte, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_corte
            FROM resenas
            WHERE calificacion IS NOT NULL
            ORDER BY fecha_corte DESC, id_resena DESC`
        );
        res.json({ resumen: summary, resenas: reviews });
    } catch (error) {
        console.error('Error al consultar las reseñas de administración:', error);
        res.status(500).json({ mensaje: 'No se pudieron consultar las reseñas.' });
    }
});

router.delete('/:id', autenticar, autorizarRoles('ADMIN', 'SUPERADMIN'), async (req, res) => {
    const id = validId(req.params.id);
    if (!id) {
        return res.status(400).json({ mensaje: 'La reseña no es válida.' });
    }

    try {
        const [result] = await db.execute(
            'DELETE FROM resenas WHERE id_resena = ? AND calificacion IS NOT NULL',
            [id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ mensaje: 'La reseña no está disponible.' });
        }
        res.json({ mensaje: 'La reseña se eliminó correctamente.' });
    } catch (error) {
        console.error('Error al eliminar la reseña:', error);
        res.status(500).json({ mensaje: 'No se pudo eliminar la reseña.' });
    }
});

router.get('/barbero', autenticar, autorizarRoles('BARBERO'), async (req, res) => {
    try {
        const [employees] = await db.execute(
            `SELECT id_empleado FROM empleados
            WHERE id_usuario = ? AND activo = 1 LIMIT 1`,
            [req.usuario.id_usuario]
        );
        if (!employees.length) {
            return res.status(404).json({ mensaje: 'No hay un perfil activo asociado a esta cuenta.' });
        }
        const employeeId = employees[0].id_empleado;
        const [[summary]] = await db.execute(
            `SELECT COUNT(*) AS cantidad, ROUND(AVG(calificacion), 2) AS promedio
            FROM resenas
            WHERE id_empleado = ? AND calificacion IS NOT NULL`,
            [employeeId]
        );
        const [reviews] = await db.execute(
            `SELECT cliente_nombre, servicio_nombre, calificacion, comentario,
                DATE_FORMAT(fecha_corte, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_corte
            FROM resenas
            WHERE id_empleado = ? AND calificacion IS NOT NULL
            ORDER BY fecha_corte DESC, id_resena DESC`,
            [employeeId]
        );
        res.json({ resumen: summary, resenas: reviews });
    } catch (error) {
        console.error('Error al consultar las reseñas del barbero:', error);
        res.status(500).json({ mensaje: 'No se pudieron consultar tus reseñas.' });
    }
});

module.exports = router;
