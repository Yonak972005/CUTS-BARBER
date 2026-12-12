const test = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const { OAuth2Client } = require('google-auth-library');
const { createMailConfiguration } = require('../servicios/correo');

function configureEnvironment(t, values) {
    for (const [key, value] of Object.entries(values)) {
        const previous = process.env[key];
        process.env[key] = value;
        t.after(() => {
            if (previous === undefined) delete process.env[key];
            else process.env[key] = previous;
        });
    }
}

function configureResend(t) {
    configureEnvironment(t, {
        MAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'test-key',
        RESEND_FROM: 'Cuts Barber <sender@example.test>',
        FRONTEND_URL: 'https://example.test/'
    });
}

function configureGmail(t) {
    configureEnvironment(t, {
        MAIL_PROVIDER: 'gmail',
        GMAIL_CLIENT_ID: 'test-client-id',
        GMAIL_CLIENT_SECRET: 'test-client-secret',
        GMAIL_REFRESH_TOKEN: 'test-refresh-token',
        GMAIL_FROM: 'Cuts Barber <sender@example.test>',
        FRONTEND_URL: 'https://example.test/'
    });
}

test('sends MIME messages through Gmail API using OAuth', async (t) => {
    configureGmail(t);
    t.mock.method(OAuth2Client.prototype, 'getAccessToken', async () => ({ token: 'test-access-token' }));
    let request;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        request = { url, options };
        return { ok: true, json: async () => ({ id: 'gmail-id' }) };
    });
    const config = createMailConfiguration();
    const result = await config.transporter.sendMail({
        from: config.from,
        to: 'recipient@example.test',
        subject: 'Restablecer contraseña',
        text: 'Enlace de recuperación'
    });
    assert.deepEqual(result, { id: 'gmail-id' });
    assert.equal(request.url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    assert.equal(request.options.headers.Authorization, 'Bearer test-access-token');
    const mime = Buffer.from(JSON.parse(request.options.body).raw, 'base64url').toString();
    assert.match(mime, /To: recipient@example\.test/);
    assert.match(mime, /From: Cuts Barber <sender@example\.test>/);
    assert.match(mime, /Content-Type: text\/plain/);
    assert.match(mime, /Subject:.*Restablecer/);
});

test('reports Gmail authorization and delivery errors', async (t) => {
    configureGmail(t);
    const oauth = t.mock.method(OAuth2Client.prototype, 'getAccessToken', async () => {
        throw { response: { data: { error: 'invalid_grant' } }, secret: 'do-not-log' };
    });
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 403 }));
    const { transporter, from } = createMailConfiguration();
    const message = { from, to: 'recipient@example.test', subject: 'Test', text: 'Test' };
    await assert.rejects(transporter.sendMail(message), /invalid_grant/);
    assert.equal(fetchMock.mock.callCount(), 0);
    oauth.mock.mockImplementation(async () => ({ token: 'test-access-token' }));
    await assert.rejects(transporter.sendMail(message), /HTTP 403/);
    fetchMock.mock.mockImplementation(async () => ({ ok: true, json: async () => ({}) }));
    await assert.rejects(transporter.sendMail(message), /respuesta de envío inválida/);
});

test('requires Gmail credentials', (t) => {
    configureGmail(t);
    delete process.env.GMAIL_REFRESH_TOKEN;
    assert.throws(() => createMailConfiguration(), /Gmail está incompleta/);
});

test('sends recovery messages through Resend over HTTPS', async (t) => {
    configureResend(t);
    const message = {
        from: process.env.RESEND_FROM,
        to: 'recipient@example.test',
        subject: 'Recupera tu contraseña',
        text: 'Enlace de recuperación'
    };
    let request;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        request = { url, options };
        return { ok: true, json: async () => ({ id: 'email-id' }) };
    });

    const config = createMailConfiguration();
    assert.equal(config.frontendUrl.href, 'https://example.test/');
    assert.equal(config.from, message.from);
    assert.deepEqual(await config.transporter.sendMail(message), { id: 'email-id' });
    assert.equal(request.url, 'https://api.resend.com/emails');
    assert.equal(request.options.method, 'POST');
    assert.equal(request.options.headers.Authorization, 'Bearer test-key');
    assert.deepEqual(JSON.parse(request.options.body), message);
});

test('propagates rejected and invalid Resend responses', async (t) => {
    configureResend(t);
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({
        ok: false,
        status: 403
    }));
    const { transporter } = createMailConfiguration();
    await assert.rejects(transporter.sendMail({}), /HTTP 403/);
    fetchMock.mock.mockImplementation(async () => ({
        ok: true,
        json: async () => ({})
    }));
    await assert.rejects(transporter.sendMail({}), /respuesta de envío inválida/);
    fetchMock.mock.mockImplementation(async () => {
        throw new Error('network failure');
    });
    await assert.rejects(transporter.sendMail({}), /network failure/);
});

test('requires Resend credentials and rejects unknown providers', (t) => {
    configureResend(t);
    delete process.env.RESEND_API_KEY;
    assert.throws(() => createMailConfiguration(), /Resend está incompleta/);
    process.env.MAIL_PROVIDER = 'unknown';
    assert.throws(() => createMailConfiguration(), /no compatible/);
});

test('continues to use SMTP when no provider is selected', (t) => {
    configureResend(t);
    delete process.env.MAIL_PROVIDER;
    for (const [key, value] of Object.entries({
        SMTP_HOST: 'smtp.example.test',
        SMTP_PORT: '587',
        SMTP_USER: 'user',
        SMTP_PASSWORD: 'password',
        SMTP_FROM: 'sender@example.test',
        SMTP_SECURE: 'false'
    })) {
        const previous = process.env[key];
        process.env[key] = value;
        t.after(() => {
            if (previous === undefined) delete process.env[key];
            else process.env[key] = previous;
        });
    }
    const transport = { sendMail() {} };
    const createTransport = t.mock.method(nodemailer, 'createTransport', () => transport);
    const config = createMailConfiguration();
    assert.equal(config.transporter, transport);
    assert.equal(config.from, 'sender@example.test');
    assert.equal(createTransport.mock.calls[0].arguments[0].host, 'smtp.example.test');
});
