const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const db = require('../config/db');
const { createSessionToken } = require('../servicios/sesiones');
const citasRouter = require('../rutas/citas');
const adminRouter = require('../rutas/administracion');

test('rescheduling resets reminders only when appointment details change', async (t) => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret';
    t.after(() => {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    });

    const user = { id_usuario: 1, id_rol: 4, rol: 'CLIENTE', estado: 1, password_hash: 'hash' };
    const token = createSessionToken(user, user.password_hash);
    t.mock.method(db, 'execute', async () => [[user]]);
    let appointment;
    const connection = {
        async beginTransaction() {},
        async rollback() {},
        async commit() {},
        release() {},
        async execute(query, params) {
            if (query.includes('SELECT id_servicio, id_empleado, estado')) return [[appointment]];
            if (query.includes('SELECT id_empleado FROM empleados')) return [[{ id_empleado: 3 }]];
            if (query.includes('FROM servicios s')) return [[{ duracion_minutos: 30 }]];
            if (query.includes('FROM horarios_empleados')) {
                return [[{ hora_inicio: '08:00', hora_fin: '18:00' }]];
            }
            if (query.includes('FROM bloqueos_horarios') || query.includes('FROM citas')) return [[]];
            if (query.includes('recordatorio_email_enviado_en = NULL')) {
                assert.match(query, /id_usuario <=> \? AND id_servicio <=> \? AND id_empleado <=> \? AND fecha_hora <=> \?/);
                assert.match(query, /recordatorio_push_enviado_en = NULL/);
                const [, userId, serviceId, employeeId, date] = params;
                if (userId !== 1 || serviceId !== 2 || employeeId !== 3 ||
                    date !== `${appointment.fecha_hora.replace('T', ' ')}:00`) {
                    appointment.remindersSent = false;
                }
                return [{ affectedRows: 1 }];
            }
            if (query.includes('SET fecha_hora = ?')) {
                appointment.fecha_hora = params[0].replace(' ', 'T').slice(0, 16);
                return [{ affectedRows: 1 }];
            }
            throw new Error(`Unexpected query: ${query}`);
        }
    };
    t.mock.method(db, 'getConnection', async () => connection);
    const app = express();
    app.use(express.json(), citasRouter);
    const server = await new Promise((resolve) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

    async function reschedule(newDate) {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/42/reagendar`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ fecha_hora: newDate })
        });
        assert.equal(response.status, 200);
    }

    appointment = {
        id_servicio: 2, id_empleado: 3, estado: 'CONFIRMADA',
        fecha_hora: '2099-01-02T09:00', remindersSent: true
    };
    await reschedule('2099-01-02T09:00');
    assert.equal(appointment.remindersSent, true);
    await reschedule('2099-01-02T10:00');
    assert.equal(appointment.remindersSent, false);
    assert.equal(appointment.fecha_hora, '2099-01-02T10:00');
});

test('admin appointment edits reset reminders when the customer changes', async (t) => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret';
    t.after(() => {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    });

    const admin = { id_usuario: 10, id_rol: 1, rol: 'SUPERADMIN', estado: 1, password_hash: 'hash' };
    const token = createSessionToken(admin, admin.password_hash);
    t.mock.method(db, 'execute', async (query) => query.includes('FROM roles')
        ? [[{ id_rol: 4 }]]
        : [[admin]]);

    let remindersSent = true;
    const connection = {
        async beginTransaction() {},
        async rollback() {},
        async commit() {},
        release() {},
        async execute(query, params) {
            if (query.includes('SELECT id_cita, duracion_minutos, estado')) {
                return [[{ id_cita: 42, duracion_minutos: 30, estado: 'CONFIRMADA' }]];
            }
            if (query.includes('FROM empleados e')) return [[{ id_empleado: 3 }]];
            if (query.includes('SELECT id_usuario FROM usuarios')) return [[{ id_usuario: 5 }]];
            if (query.includes('FROM servicios s')) return [[{ duracion_minutos: 30 }]];
            if (query.includes('FROM horarios_empleados')) {
                return [[{ hora_inicio: '08:00', hora_fin: '18:00' }]];
            }
            if (query.includes('FROM bloqueos_horarios') || query.includes('FROM citas')) return [[]];
            if (query.includes('recordatorio_email_enviado_en = NULL')) {
                assert.match(query, /id_usuario <=> \?/);
                assert.deepEqual(params, [42, 5, 2, 3, '2099-01-02 09:00:00']);
                remindersSent = false;
                return [{ affectedRows: 1 }];
            }
            if (query.includes('SET id_usuario = ?')) return [{ affectedRows: 1 }];
            throw new Error(`Unexpected query: ${query}`);
        }
    };
    t.mock.method(db, 'getConnection', async () => connection);
    const app = express();
    app.use(express.json(), adminRouter);
    const server = await new Promise((resolve) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    const response = await fetch(`http://127.0.0.1:${server.address().port}/citas/42`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            id_usuario: 5, id_servicio: 2, id_empleado: 3,
            fecha_hora: '2099-01-02T09:00', estado: 'CONFIRMADA'
        })
    });
    assert.equal(response.status, 200);
    assert.equal(remindersSent, false);
});
