const nodemailer = require('nodemailer');

function createMailConfiguration() {
    const provider = process.env.MAIL_PROVIDER || 'smtp';
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT);
    const user = process.env.SMTP_USER;
    const password = process.env.SMTP_PASSWORD;
    const from = provider === 'resend' ? process.env.RESEND_FROM : process.env.SMTP_FROM;
    const frontendUrl = new URL(
        process.env.FRONTEND_URL ||
        'http://127.0.0.1:5500/Barberia/Fronted/index.html'
    );

    if (!from || !['http:', 'https:'].includes(frontendUrl.protocol)) {
        throw new Error('La configuración del remitente o FRONTEND_URL está incompleta.');
    }

    if (provider === 'resend') {
        const apiKey = process.env.RESEND_API_KEY;
        if (!apiKey) {
            throw new Error('RESEND_API_KEY no está configurada.');
        }

        return {
            from,
            frontendUrl,
            transporter: {
                async sendMail({ from, to, subject, text }) {
                    const response = await fetch('https://api.resend.com/emails', {
                        method: 'POST',
                        headers: {
                            Authorization: `Bearer ${apiKey}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ from, to, subject, text }),
                        signal: AbortSignal.timeout(15000)
                    });
                    if (!response.ok) {
                        throw new Error(`Resend rechazó el correo (HTTP ${response.status}).`);
                    }
                    return response.json();
                }
            }
        };
    }

    if (provider !== 'smtp') {
        throw new Error('MAIL_PROVIDER debe ser smtp o resend.');
    }
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !user || !password) {
        throw new Error('La configuración de SMTP está incompleta.');
    }

    return {
        from,
        frontendUrl,
        transporter: nodemailer.createTransport({
            host,
            port,
            secure: process.env.SMTP_SECURE === 'true',
            auth: { user, pass: password }
        })
    };
}

module.exports = { createMailConfiguration };
