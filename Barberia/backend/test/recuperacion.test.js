const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const express = require('express');
const db = require('../config/db');
const authRoutes = require('../rutas/autenticacion');

async function postRecovery(app) {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
        return await new Promise((resolve, reject) => {
            const request = http.request({
                hostname: '127.0.0.1',
                port: server.address().port,
                path: '/api/auth/recuperar',
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            }, (response) => {
                response.resume();
                response.on('end', () => resolve(response.statusCode));
            });
            request.on('error', reject);
            request.end(JSON.stringify({ email: 'customer@example.com' }));
        });
    } finally {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
}

test('recovery sends a link through Resend matching the stored token hash', async (t) => {
    const previous = {};
    for (const [key, value] of Object.entries({
        MAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'test-key',
        RESEND_FROM: 'noreply@example.com',
        FRONTEND_URL: 'https://example.com/'
    })) {
        previous[key] = process.env[key];
        process.env[key] = value;
    }
    t.after(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });

    let storedHash;
    t.mock.method(db, 'execute', async (query, params) => {
        if (query.includes('FROM usuarios')) {
            return [[{ id_usuario: 1, email: 'customer@example.com' }]];
        }
        if (query.includes('INSERT INTO password_reset_tokens')) {
            storedHash = params[1];
            return [{ affectedRows: 1 }];
        }
        throw new Error('Unexpected database query');
    });
    let sentMail;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        sentMail = JSON.parse(options.body);
        return { ok: true, json: async () => ({ id: 'mail-id' }) };
    });

    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    assert.equal(await postRecovery(app), 200);
    assert.equal(sentMail.to, 'customer@example.com');
    const token = new URL(sentMail.text.match(/https:\/\/\S+/)[0]).searchParams.get('restablecer');
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal(crypto.createHash('sha256').update(token).digest('hex'), storedHash);
});
