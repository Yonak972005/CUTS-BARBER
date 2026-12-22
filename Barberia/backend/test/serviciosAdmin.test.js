const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const db = require('../config/db');
const { createSessionToken } = require('../servicios/sesiones');
const adminRouter = require('../rutas/administracion');

test('admin can permanently delete a service only when it has no appointments', async (t) => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret';
    t.after(() => {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    });

    const admin = { id_usuario: 10, id_rol: 1, rol: 'SUPERADMIN', estado: 1, password_hash: 'hash' };
    const token = createSessionToken(admin, admin.password_hash);
    t.mock.method(db, 'execute', async () => [[admin]]);

    let hasAppointments = false;
    let deleteCount = 0;
    const connection = {
        async beginTransaction() {},
        async rollback() {},
        async commit() {},
        release() {},
        async execute(query) {
            if (query.includes('SELECT id_servicio FROM servicios')) {
                return [[{ id_servicio: 12 }]];
            }
            if (query.includes('SELECT id_cita FROM citas')) {
                return [hasAppointments ? [{ id_cita: 25 }] : []];
            }
            if (query.includes('DELETE FROM empleado_servicios')) {
                return [{ affectedRows: 1 }];
            }
            if (query.includes('DELETE FROM servicios')) {
                deleteCount += 1;
                return [{ affectedRows: 1 }];
            }
            throw new Error(`Unexpected query: ${query}`);
        }
    };
    t.mock.method(db, 'getConnection', async () => connection);

    const app = express();
    app.use(express.json(), adminRouter);
    const server = await new Promise((resolve) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    t.after(() => new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    }));

    async function deleteService() {
        return fetch(`http://127.0.0.1:${server.address().port}/servicios/12`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` }
        });
    }

    const deletedResponse = await deleteService();
    assert.equal(deletedResponse.status, 200);
    assert.equal((await deletedResponse.json()).mensaje, 'Servicio eliminado.');
    assert.equal(deleteCount, 1);

    hasAppointments = true;
    const conflictResponse = await deleteService();
    assert.equal(conflictResponse.status, 409);
    assert.match((await conflictResponse.json()).mensaje, /citas registradas/);
    assert.equal(deleteCount, 1);
});

test('admin can save service descriptions up to 2000 characters', async (t) => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret';
    t.after(() => {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    });

    const admin = { id_usuario: 10, id_rol: 1, rol: 'SUPERADMIN', estado: 1, password_hash: 'hash' };
    const token = createSessionToken(admin, admin.password_hash);
    let insertedDescription;
    let insertCount = 0;
    t.mock.method(db, 'execute', async (query, params) => {
        if (query.includes('INSERT INTO servicios')) {
            insertedDescription = params[2];
            insertCount += 1;
            return [{ insertId: 7 }];
        }
        return [[admin]];
    });

    const app = express();
    app.use(express.json(), adminRouter);
    const server = await new Promise((resolve) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    t.after(() => new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    }));

    async function createService(description) {
        return fetch(`http://127.0.0.1:${server.address().port}/servicios`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                nombre: 'Servicio de prueba',
                precio: 10000,
                descripcion: description,
                duracion_minutos: 60
            })
        });
    }

    const validDescription = 'a'.repeat(2000);
    const createdResponse = await createService(validDescription);
    assert.equal(createdResponse.status, 201);
    assert.equal(insertedDescription, validDescription);

    const invalidResponse = await createService('a'.repeat(2001));
    assert.equal(invalidResponse.status, 400);
    assert.equal(insertCount, 1);
});
