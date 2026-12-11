const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { autenticar, autorizarRoles } = require('../middleware/autenticacion');
const { getPushConfiguration } = require('../servicios/notificacionesPush');

function validEndpoint(value) {
    if (typeof value !== 'string' || value.length > 2048) {
        return null;
    }

    try {
        const endpoint = new URL(value);
        const supportedHost =
            endpoint.hostname === 'fcm.googleapis.com' ||
            endpoint.hostname.endsWith('.push.services.mozilla.com') ||
            endpoint.hostname === 'push.services.mozilla.com' ||
            endpoint.hostname === 'web.push.apple.com' ||
            endpoint.hostname.endsWith('.notify.windows.com');
        if (
            endpoint.protocol !== 'https:' ||
            endpoint.username ||
            endpoint.password ||
            !supportedHost
        ) {
            return null;
        }
        return endpoint.toString();
    } catch {
        return null;
    }
}

function validPushKey(value) {
    return typeof value === 'string' &&
        value.length >= 16 &&
        value.length <= 255 &&
        /^[A-Za-z0-9_-]+$/.test(value);
}

function hashEndpoint(endpoint) {
    return crypto.createHash('sha256').update(endpoint).digest('hex');
}

router.get('/vapid-public-key', (req, res) => {
    try {
        const { publicKey } = getPushConfiguration();
        res.json({ publicKey });
    } catch (error) {
        console.error('Las notificaciones push no están configuradas:', error.message);
        res.status(503).json({
            mensaje: 'Las notificaciones push todavía no están configuradas en el servidor.'
        });
    }
});

router.post(
    '/suscripciones',
    autenticar,
    autorizarRoles('CLIENTE', 'BARBERO'),
    async (req, res) => {
        const endpoint = validEndpoint(req.body?.endpoint);
        const p256dh = req.body?.keys?.p256dh;
        const authKey = req.body?.keys?.auth;
        if (!endpoint || !validPushKey(p256dh) || !validPushKey(authKey)) {
            return res.status(400).json({
                mensaje: 'La suscripción de notificaciones no es válida.'
            });
        }

        try {
            await db.execute(
                `INSERT INTO suscripciones_push
                    (id_usuario, endpoint, endpoint_hash, p256dh, auth_key)
                VALUES (?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    id_usuario = VALUES(id_usuario),
                    endpoint = VALUES(endpoint),
                    p256dh = VALUES(p256dh),
                    auth_key = VALUES(auth_key)`,
                [
                    req.usuario.id_usuario,
                    endpoint,
                    hashEndpoint(endpoint),
                    p256dh,
                    authKey
                ]
            );
            res.status(201).json({ mensaje: 'Notificaciones push activadas en este dispositivo.' });
        } catch (error) {
            console.error('Error al guardar la suscripción push:', error);
            res.status(500).json({ mensaje: 'No se pudo guardar la suscripción de notificaciones.' });
        }
    }
);

router.delete(
    '/suscripciones',
    autenticar,
    autorizarRoles('CLIENTE', 'BARBERO'),
    async (req, res) => {
        const endpoint = validEndpoint(req.body?.endpoint);
        if (!endpoint) {
            return res.status(400).json({
                mensaje: 'La suscripción de notificaciones no es válida.'
            });
        }

        try {
            await db.execute(
                'DELETE FROM suscripciones_push WHERE id_usuario = ? AND endpoint_hash = ?',
                [req.usuario.id_usuario, hashEndpoint(endpoint)]
            );
            res.json({ mensaje: 'Notificaciones push desactivadas en este dispositivo.' });
        } catch (error) {
            console.error('Error al eliminar la suscripción push:', error);
            res.status(500).json({ mensaje: 'No se pudo desactivar la suscripción de notificaciones.' });
        }
    }
);

module.exports = router;
