const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { autenticar } = require('../middleware/autenticacion');
const { createSessionToken } = require('../servicios/sesiones');
const authRouter = require('../rutas/autenticacion');

function authenticate(token) {
    const req = { get: () => `Bearer ${token}` };
    const result = {};
    const res = {
        status(status) {
            result.status = status;
            return this;
        },
        json(body) {
            result.body = body;
            return result;
        }
    };
    return autenticar(req, res, () => {
        result.user = req.usuario;
    }).then(() => result);
}

test('password changes invalidate old sessions while a new session remains valid', async (t) => {
    const originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret';
    t.after(() => {
        if (originalSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = originalSecret;
    });

    const user = { id_usuario: 12, id_rol: 4, estado: 1, rol: 'CLIENTE', password_hash: 'old-hash' };
    t.mock.method(db, 'execute', async () => [[user]]);
    const oldToken = createSessionToken(user, user.password_hash);
    const claims = jwt.decode(oldToken);
    assert.equal(claims.exp - claims.iat, 30 * 24 * 60 * 60);
    assert.equal((await authenticate(oldToken)).user.id_usuario, 12);

    user.password_hash = 'new-hash';
    assert.equal((await authenticate(oldToken)).status, 401);
    const newToken = createSessionToken(user, user.password_hash);
    assert.equal((await authenticate(newToken)).user.id_usuario, 12);

    const legacyToken = jwt.sign({ id_usuario: 12 }, process.env.JWT_SECRET);
    assert.equal((await authenticate(legacyToken)).status, 401);
});

test('changing a password returns a usable session and revokes the old one', async (t) => {
    const originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret';
    t.after(() => {
        if (originalSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = originalSecret;
    });

    const user = {
        id_usuario: 12, id_rol: 4, estado: 1, rol: 'CLIENTE',
        password_hash: await bcrypt.hash('OldPassword1!', 10)
    };
    const oldToken = createSessionToken(user, user.password_hash);
    t.mock.method(db, 'execute', async () => [[user]]);
    const connection = {
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {},
        async execute(query, params) {
            if (query.includes('SELECT password_hash')) return [[{ password_hash: user.password_hash }]];
            if (query.includes('UPDATE usuarios')) {
                user.password_hash = params[0];
                return [{ affectedRows: 1 }];
            }
            if (query.includes('DELETE FROM password_reset_tokens')) return [{ affectedRows: 0 }];
            throw new Error(`Unexpected query: ${query}`);
        }
    };
    t.mock.method(db, 'getConnection', async () => connection);
    const app = express();
    app.use(express.json(), authRouter);
    const server = await new Promise((resolve) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    const response = await fetch(`http://127.0.0.1:${server.address().port}/cuenta/contrasena`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${oldToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password_actual: 'OldPassword1!', password_nueva: 'NewPassword1!' })
    });
    assert.equal(response.status, 200);
    const { token } = await response.json();
    assert.equal((await authenticate(oldToken)).status, 401);
    assert.equal((await authenticate(token)).user.id_usuario, 12);
});
