const test = require('node:test');
const assert = require('node:assert/strict');
const { createMailConfiguration } = require('../servicios/correo');

const variables = [
    'MAIL_PROVIDER', 'RESEND_API_KEY', 'RESEND_FROM', 'FRONTEND_URL',
    'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'
];

function configure(t, values) {
    const previous = Object.fromEntries(variables.map((key) => [key, process.env[key]]));
    for (const key of variables) {
        delete process.env[key];
    }
    Object.assign(process.env, values);
    t.after(() => {
        for (const key of variables) {
            if (previous[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = previous[key];
            }
        }
    });
}

test('Resend sends mail over HTTPS with the configured sender', async (t) => {
    configure(t, {
        MAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'test-key',
        RESEND_FROM: 'Cuts Barber <noreply@example.com>',
        FRONTEND_URL: 'https://example.com/'
    });
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => ({
        ok: true,
        json: async () => ({ id: 'mail-id' })
    }));

    const mail = createMailConfiguration();
    const result = await mail.transporter.sendMail({
        from: mail.from,
        to: 'customer@example.com',
        subject: 'Recovery',
        text: 'Reset link'
    });

    assert.deepEqual(result, { id: 'mail-id' });
    assert.equal(mail.frontendUrl.href, 'https://example.com/');
    assert.equal(fetchMock.mock.calls[0].arguments[0], 'https://api.resend.com/emails');
    const options = fetchMock.mock.calls[0].arguments[1];
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    assert.deepEqual(JSON.parse(options.body), {
        from: 'Cuts Barber <noreply@example.com>',
        to: 'customer@example.com',
        subject: 'Recovery',
        text: 'Reset link'
    });
    assert.equal(options.method, 'POST');
    assert.ok(options.signal instanceof AbortSignal);
});

test('Resend errors are propagated so callers do not report success', async (t) => {
    configure(t, {
        MAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'test-key',
        RESEND_FROM: 'noreply@example.com'
    });
    t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 403 }));
    await assert.rejects(
        createMailConfiguration().transporter.sendMail({ to: 'customer@example.com' }),
        /HTTP 403/
    );
});

test('Resend requires its own configuration instead of falling back to SMTP', (t) => {
    configure(t, {
        MAIL_PROVIDER: 'resend',
        RESEND_FROM: 'noreply@example.com',
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: '587',
        SMTP_USER: 'user',
        SMTP_PASSWORD: 'password',
        SMTP_FROM: 'smtp@example.com'
    });
    assert.throws(() => createMailConfiguration(), /RESEND_API_KEY/);
});

test('SMTP remains the default provider', (t) => {
    configure(t, {
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: '587',
        SMTP_USER: 'user',
        SMTP_PASSWORD: 'password',
        SMTP_FROM: 'smtp@example.com'
    });
    const mail = createMailConfiguration();
    assert.equal(mail.from, 'smtp@example.com');
    assert.equal(mail.transporter.options.host, 'smtp.example.com');
    assert.equal(mail.transporter.options.port, 587);
});
