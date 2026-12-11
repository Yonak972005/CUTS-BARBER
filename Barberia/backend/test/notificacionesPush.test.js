const test = require('node:test');
const assert = require('node:assert/strict');
const {
    notifyBarberOfNewAppointment
} = require('../servicios/notificacionesPush');

function createDatabase(appointment, subscriptions) {
    const calls = [];
    return {
        calls,
        async execute(query, parameters) {
            calls.push({ query, parameters });
            if (query.includes('FROM citas c')) {
                return [[appointment].filter(Boolean), []];
            }
            if (query.includes('FROM suscripciones_push')) {
                return [subscriptions, []];
            }
            throw new Error(`Unexpected query: ${query}`);
        }
    };
}

test('notifies the account connected to the barber assigned to a new appointment', async () => {
    const appointment = {
        id_cita: 42,
        barbero_usuario_id: 7,
        servicio: 'Corte',
        fecha_hora: '2026-12-12T10:00:00-05:00'
    };
    const subscription = {
        id_suscripcion: 3,
        endpoint: 'https://push.example.test/device',
        p256dh: 'public-key',
        auth_key: 'auth-key'
    };
    const db = createDatabase(appointment, [subscription]);
    let delivery;
    const pushClient = {
        async sendNotification(target, payload, options) {
            delivery = { target, payload: JSON.parse(payload), options };
        }
    };
    const originalFrontendUrl = process.env.FRONTEND_URL;
    process.env.FRONTEND_URL = 'https://cutsbarber.example/index.html';

    try {
        const delivered = await notifyBarberOfNewAppointment(db, 42, pushClient);

        assert.equal(delivered, 1);
        assert.deepEqual(db.calls[1].parameters, [7]);
        assert.equal(delivery.target.endpoint, subscription.endpoint);
        assert.equal(delivery.payload.title, 'Nueva cita solicitada');
        assert.match(delivery.payload.body, /Corte/);
        assert.equal(delivery.payload.tag, 'cutsbarber-new-appointment-42');
        assert.equal(delivery.payload.url, 'https://cutsbarber.example/barbero.html');
        assert.equal(delivery.options.urgency, 'high');
    } finally {
        if (originalFrontendUrl === undefined) {
            delete process.env.FRONTEND_URL;
        } else {
            process.env.FRONTEND_URL = originalFrontendUrl;
        }
    }
});

test('does not request push configuration when the barber has no registered device', async () => {
    const db = createDatabase({
        id_cita: 42,
        barbero_usuario_id: 7,
        servicio: 'Corte',
        fecha_hora: '2026-12-12T10:00:00-05:00'
    }, []);

    assert.equal(await notifyBarberOfNewAppointment(db, 42), 0);
    assert.equal(db.calls.length, 2);
});
