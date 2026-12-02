
const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { autenticar } = require('../middleware/autenticacion');

router.use(autenticar);

// El personal autorizado ve todas las citas; los clientes solo las propias.
router.get('/', async (req, res) => {
    try {
        const esPersonal = ['SUPERADMIN', 'ADMIN', 'BARBERO'].includes(req.usuario.rol);
        const [rows] = esPersonal
            ? await db.query('SELECT * FROM citas')
            : await db.execute(
                'SELECT * FROM citas WHERE id_usuario = ?',
                [req.usuario.id_usuario]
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
