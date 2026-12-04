const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { autenticar, autorizarRoles } = require('../middleware/autenticacion');

const editableContent = {
    mensaje_superior: 120,
    hero_eyebrow: 120,
    hero_titulo: 120,
    hero_destacado: 120,
    hero_descripcion: 500,
    servicios_eyebrow: 120,
    servicios_titulo: 120,
    servicios_intro: 500,
    equipo_eyebrow: 120,
    equipo_titulo: 120,
    equipo_intro: 500,
    barberia_eyebrow: 120,
    barberia_titulo: 120,
    barberia_descripcion: 1000
};

router.get('/', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT clave, valor FROM contenido_sitio'
        );
        res.json(Object.fromEntries(rows.map(({ clave, valor }) => [clave, valor])));
    } catch (error) {
        console.error('Error al consultar el contenido del sitio:', error);
        res.status(500).json({
            mensaje: 'No se pudo obtener el contenido del sitio.'
        });
    }
});

router.put(
    '/',
    autenticar,
    autorizarRoles('ADMIN', 'SUPERADMIN'),
    async (req, res) => {
        const content = req.body;
        if (!content || typeof content !== 'object' || Array.isArray(content)) {
            return res.status(400).json({
                mensaje: 'El contenido enviado no es válido.'
            });
        }

        const entries = Object.entries(content);
        if (
            entries.length === 0 ||
            entries.some(([key, value]) =>
                !Object.prototype.hasOwnProperty.call(editableContent, key) ||
                typeof value !== 'string' ||
                value.trim().length === 0 ||
                value.trim().length > editableContent[key]
            )
        ) {
            return res.status(400).json({
                mensaje: 'Revisa los campos: no pueden estar vacíos ni superar su longitud permitida.'
            });
        }

        let connection;
        try {
            connection = await db.getConnection();
            await connection.beginTransaction();

            for (const [clave, valor] of entries) {
                await connection.execute(
                    `INSERT INTO contenido_sitio (clave, valor)
                    VALUES (?, ?)
                    ON DUPLICATE KEY UPDATE valor = VALUES(valor)`,
                    [clave, valor.trim()]
                );
            }

            await connection.commit();
            res.json({
                mensaje: 'El contenido de la página se actualizó correctamente.'
            });
        } catch (error) {
            if (connection) {
                await connection.rollback();
            }
            console.error('Error al actualizar el contenido del sitio:', error);
            res.status(500).json({
                mensaje: 'No se pudo guardar el contenido del sitio.'
            });
        } finally {
            if (connection) {
                connection.release();
            }
        }
    }
);

module.exports = router;
