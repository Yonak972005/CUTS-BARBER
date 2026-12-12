const test = require('node:test');
const assert = require('node:assert/strict');
const {
    sendAppointmentReminders,
    sendAppointmentPushReminders
} = require('../servicios/trabajosProgramados');

for (const channel of ['email', 'push']) {
    for (const changed of [false, true]) {
        test(`${channel} delivery ${changed ? 'does not mark a rescheduled appointment' : 'marks an unchanged appointment'} as sent`, async () => {
            const appointment = {
                id_cita: 1, id_usuario: 2, id_servicio: 3, id_empleado: 4,
                fecha_hora: '2099-01-02T10:00:00-05:00',
                fecha_hora_snapshot: '2099-01-02 10:00:00',
                cliente: 'Cliente', email: 'cliente@example.test', servicio: 'Corte', barbero: 'Barbero'
            };
            let currentDate = appointment.fecha_hora_snapshot;
            let markedSent = false;
            const db = {
                async execute(query, params) {
                    if (query.includes('FROM citas c')) return [[{ ...appointment }]];
                    if (query.includes('FROM suscripciones_push')) {
                        return [[{ endpoint: 'endpoint', p256dh: 'key', auth_key: 'auth' }]];
                    }
                    if (query.includes('UPDATE citas')) {
                        assert.match(query, /id_usuario = \? AND id_servicio = \?/);
                        assert.match(query, /id_empleado = \? AND fecha_hora = \?/);
                        if (params[4] !== currentDate) return [{ affectedRows: 0 }];
                        if (query.includes(`recordatorio_${channel}_enviado_en = UTC_TIMESTAMP()`)) {
                            markedSent = true;
                        }
                        return [{ affectedRows: 1 }];
                    }
                    throw new Error(`Unexpected query: ${query}`);
                }
            };
            const deliver = async () => {
                if (changed) currentDate = '2099-01-03 10:00:00';
            };
            if (channel === 'email') {
                await sendAppointmentReminders(db, { from: 'sender@example.test', transporter: { sendMail: deliver } });
            } else {
                await sendAppointmentPushReminders(db, { sendNotification: deliver });
            }
            assert.equal(markedSent, !changed);
        });
    }
}
