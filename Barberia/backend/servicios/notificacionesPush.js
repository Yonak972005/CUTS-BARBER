const webPush = require('web-push');

function getPushConfiguration() {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;

    if (!publicKey || !privateKey || !subject) {
        throw new Error('Configura VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT.');
    }

    if (!/^mailto:\S+@\S+$/.test(subject) && !/^https:\/\/\S+$/.test(subject)) {
        throw new Error('VAPID_SUBJECT debe ser un correo mailto: o una URL HTTPS.');
    }

    webPush.setVapidDetails(subject, publicKey, privateKey);
    return { publicKey, webPush };
}

async function sendPushNotificationToUser(db, userId, payload, pushClient) {
    const [subscriptions] = await db.execute(
        `SELECT id_suscripcion, endpoint, p256dh, auth_key
        FROM suscripciones_push
        WHERE id_usuario = ?`,
        [userId]
    );
    if (!subscriptions.length) {
        return 0;
    }

    const client = pushClient || getPushConfiguration().webPush;
    let delivered = 0;
    for (const subscription of subscriptions) {
        try {
            await client.sendNotification(
                {
                    endpoint: subscription.endpoint,
                    keys: { p256dh: subscription.p256dh, auth: subscription.auth_key }
                },
                payload,
                { TTL: 60 * 60, urgency: 'high' }
            );
            delivered += 1;
        } catch (error) {
            if ([404, 410].includes(error.statusCode)) {
                await db.execute(
                    'DELETE FROM suscripciones_push WHERE id_suscripcion = ?',
                    [subscription.id_suscripcion]
                );
            }
            console.error(
                `No se pudo enviar push al usuario ${userId} (HTTP ${error.statusCode || 'desconocido'}).`
            );
        }
    }
    return delivered;
}

async function notifyBarberOfNewAppointment(db, appointmentId, pushClient) {
    const [appointments] = await db.execute(
        `SELECT c.id_cita, e.id_usuario AS barbero_usuario_id, s.nombre AS servicio,
            DATE_FORMAT(c.fecha_hora, '%Y-%m-%dT%H:%i:%s-05:00') AS fecha_hora
        FROM citas c
        INNER JOIN empleados e ON e.id_empleado = c.id_empleado
        INNER JOIN servicios s ON s.id_servicio = c.id_servicio
        WHERE c.id_cita = ?
        LIMIT 1`,
        [appointmentId]
    );
    if (!appointments.length) {
        throw new Error(`No se encontró la cita ${appointmentId} para notificar al barbero.`);
    }

    const appointment = appointments[0];
    if (!appointment.barbero_usuario_id) {
        return 0;
    }

    const appointmentDate = new Date(appointment.fecha_hora).toLocaleString('es-CO', {
        timeZone: 'America/Bogota',
        dateStyle: 'medium',
        timeStyle: 'short'
    });
    const frontendUrl = process.env.FRONTEND_URL ||
        'http://127.0.0.1:5500/Barberia/Fronted/index.html';
    const payload = JSON.stringify({
        title: 'Nueva cita solicitada',
        body: `${appointment.servicio}, ${appointmentDate}.`,
        tag: `cutsbarber-new-appointment-${appointment.id_cita}`,
        url: new URL('barbero.html', frontendUrl).href
    });

    return sendPushNotificationToUser(
        db,
        appointment.barbero_usuario_id,
        payload,
        pushClient
    );
}

module.exports = {
    getPushConfiguration,
    notifyBarberOfNewAppointment,
    sendPushNotificationToUser
};
