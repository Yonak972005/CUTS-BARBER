const { createMailConfiguration } = require('./correo');
const { getPushConfiguration, sendPushNotificationToUser } = require('./notificacionesPush');

async function removeExpiredAppointments(db) {
    const [result] = await db.execute(
        `DELETE FROM citas
        WHERE estado <> 'COMPLETADA'
            AND DATE_ADD(fecha_hora, INTERVAL duracion_minutos MINUTE)
                <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR)`
    );
    if (result.affectedRows > 0) {
        console.log(`Se eliminaron ${result.affectedRows} citas vencidas no completadas.`);
    }
}

async function sendAppointmentReminders(db, mailConfiguration) {
    const [appointments] = await db.execute(
        `SELECT c.id_cita, c.id_usuario, c.id_servicio, c.id_empleado, c.fecha_hora,
            DATE_FORMAT(c.fecha_hora, '%Y-%m-%d %H:%i:%s') AS fecha_hora_snapshot,
            u.nombre AS cliente, u.email,
            s.nombre AS servicio, e.nombre AS barbero
        FROM citas c
        INNER JOIN usuarios u ON u.id_usuario = c.id_usuario
        INNER JOIN servicios s ON s.id_servicio = c.id_servicio
        INNER JOIN empleados e ON e.id_empleado = c.id_empleado
        WHERE c.estado IN ('PENDIENTE', 'CONFIRMADA')
            AND u.email IS NOT NULL AND TRIM(u.email) <> ''
            AND c.recordatorio_email_enviado_en IS NULL
            AND (
                c.recordatorio_email_intentado_en IS NULL
                OR c.recordatorio_email_intentado_en < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)
            )
            AND c.fecha_hora BETWEEN
                DATE_ADD(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), INTERVAL 175 MINUTE)
                AND DATE_ADD(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), INTERVAL 180 MINUTE)
        ORDER BY c.fecha_hora
        LIMIT 50`
    );

    for (const appointment of appointments) {
        const snapshot = [
            appointment.id_cita, appointment.id_usuario, appointment.id_servicio,
            appointment.id_empleado, appointment.fecha_hora_snapshot
        ];
        const [claim] = await db.execute(
            `UPDATE citas SET recordatorio_email_intentado_en = UTC_TIMESTAMP()
            WHERE id_cita = ? AND recordatorio_email_enviado_en IS NULL
                AND id_usuario = ? AND id_servicio = ? AND id_empleado = ? AND fecha_hora = ?
                AND estado IN ('PENDIENTE', 'CONFIRMADA')
                AND (
                    recordatorio_email_intentado_en IS NULL
                    OR recordatorio_email_intentado_en < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 10 MINUTE)
                )`,
            snapshot
        );
        if (claim.affectedRows !== 1) {
            continue;
        }

        try {
            const appointmentDate = new Date(appointment.fecha_hora).toLocaleString('es-CO', {
                timeZone: 'America/Bogota',
                dateStyle: 'full',
                timeStyle: 'short'
            });
            await mailConfiguration.transporter.sendMail({
                from: mailConfiguration.from,
                to: appointment.email,
                subject: 'Recordatorio de tu cita | Cuts Barber',
                text: [
                    `Hola ${appointment.cliente},`,
                    '',
                    `Te recordamos que tu cita de ${appointment.servicio} con ${appointment.barbero} es el ${appointmentDate}.`,
                    'Te esperamos en Cuts Barber.'
                ].join('\n')
            });
            await db.execute(
                `UPDATE citas
                SET recordatorio_email_enviado_en = UTC_TIMESTAMP(),
                    recordatorio_email_intentado_en = NULL
                WHERE id_cita = ? AND id_usuario = ? AND id_servicio = ?
                    AND id_empleado = ? AND fecha_hora = ?
                    AND recordatorio_email_intentado_en IS NOT NULL`,
                snapshot
            );
        } catch (error) {
            await db.execute(
                `UPDATE citas SET recordatorio_email_intentado_en = NULL
                WHERE id_cita = ? AND id_usuario = ? AND id_servicio = ?
                    AND id_empleado = ? AND fecha_hora = ?
                    AND recordatorio_email_enviado_en IS NULL`,
                snapshot
            );
            console.error(`No se pudo enviar el recordatorio para la cita ${appointment.id_cita}:`, error);
        }
    }
}

async function sendAppointmentPushReminders(db, pushClient) {
    const [appointments] = await db.execute(
        `SELECT c.id_cita, c.id_usuario, c.id_servicio, c.id_empleado, c.fecha_hora,
            DATE_FORMAT(c.fecha_hora, '%Y-%m-%d %H:%i:%s') AS fecha_hora_snapshot,
            s.nombre AS servicio,
            e.nombre AS barbero
        FROM citas c
        INNER JOIN usuarios u ON u.id_usuario = c.id_usuario
        INNER JOIN servicios s ON s.id_servicio = c.id_servicio
        INNER JOIN empleados e ON e.id_empleado = c.id_empleado
        WHERE c.estado IN ('PENDIENTE', 'CONFIRMADA')
            AND u.estado = 1
            AND c.recordatorio_push_enviado_en IS NULL
            AND (
                c.recordatorio_push_intentado_en IS NULL
                OR c.recordatorio_push_intentado_en < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
            )
            AND c.fecha_hora BETWEEN
                DATE_ADD(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), INTERVAL 175 MINUTE)
                AND DATE_ADD(DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 HOUR), INTERVAL 180 MINUTE)
            AND EXISTS (
                SELECT 1 FROM suscripciones_push ps
                WHERE ps.id_usuario = c.id_usuario
            )
        ORDER BY c.fecha_hora
        LIMIT 50`
    );

    for (const appointment of appointments) {
        const snapshot = [
            appointment.id_cita, appointment.id_usuario, appointment.id_servicio,
            appointment.id_empleado, appointment.fecha_hora_snapshot
        ];
        const [claim] = await db.execute(
            `UPDATE citas SET recordatorio_push_intentado_en = UTC_TIMESTAMP()
            WHERE id_cita = ? AND recordatorio_push_enviado_en IS NULL
                AND id_usuario = ? AND id_servicio = ? AND id_empleado = ? AND fecha_hora = ?
                AND estado IN ('PENDIENTE', 'CONFIRMADA')
                AND (
                    recordatorio_push_intentado_en IS NULL
                    OR recordatorio_push_intentado_en < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
                )`,
            snapshot
        );
        if (claim.affectedRows !== 1) {
            continue;
        }

        const appointmentDate = new Date(appointment.fecha_hora).toLocaleString('es-CO', {
            timeZone: 'America/Bogota',
            dateStyle: 'medium',
            timeStyle: 'short'
        });
        const payload = JSON.stringify({
            title: 'Tu cita es en aproximadamente 3 horas',
            body: `${appointment.servicio} con ${appointment.barbero}, el ${appointmentDate}.`,
            tag: `cutsbarber-appointment-${appointment.id_cita}`,
            url: process.env.FRONTEND_URL ||
                'http://127.0.0.1:5500/Barberia/Fronted/index.html'
        });

        const delivered = await sendPushNotificationToUser(
            db, appointment.id_usuario, payload, pushClient
        );

        if (delivered > 0) {
            await db.execute(
                `UPDATE citas
                SET recordatorio_push_enviado_en = UTC_TIMESTAMP(),
                    recordatorio_push_intentado_en = NULL
                WHERE id_cita = ? AND id_usuario = ? AND id_servicio = ?
                    AND id_empleado = ? AND fecha_hora = ?
                    AND recordatorio_push_intentado_en IS NOT NULL`,
                snapshot
            );
        }
    }
}

function startScheduledTasks(db) {
    let mailConfiguration;
    try {
        mailConfiguration = createMailConfiguration();
    } catch (error) {
        console.error('Los recordatorios por correo están desactivados: configuración de correo inválida.', error);
    }

    let pushClient;
    try {
        ({ webPush: pushClient } = getPushConfiguration());
    } catch (error) {
        console.error('Los recordatorios push están desactivados:', error.message);
    }

    const runReminders = () => {
        if (!mailConfiguration) {
            return;
        }
        sendAppointmentReminders(db, mailConfiguration).catch((error) => {
            console.error('Falló el proceso de recordatorios de citas:', error);
        });
    };
    const runCleanup = () => {
        removeExpiredAppointments(db).catch((error) => {
            console.error('Falló la limpieza de citas vencidas:', error);
        });
    };
    const runPushReminders = () => {
        if (!pushClient) {
            return;
        }
        sendAppointmentPushReminders(db, pushClient).catch((error) => {
            console.error('Falló el proceso de recordatorios push:', error);
        });
    };

    runReminders();
    runPushReminders();
    runCleanup();
    setInterval(runReminders, 60 * 1000);
    setInterval(runPushReminders, 60 * 1000);
    setInterval(runCleanup, 15 * 60 * 1000);
}

module.exports = { startScheduledTasks, sendAppointmentReminders, sendAppointmentPushReminders };
