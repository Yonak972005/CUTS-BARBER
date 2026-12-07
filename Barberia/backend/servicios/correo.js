const nodemailer = require('nodemailer');

function createMailConfiguration() {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT);
    const user = process.env.SMTP_USER;
    const password = process.env.SMTP_PASSWORD;
    const from = process.env.SMTP_FROM;
    const frontendUrl = new URL(
        process.env.FRONTEND_URL ||
        'http://127.0.0.1:5500/Barberia/Fronted/index.html'
    );

    if (
        !host ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535 ||
        !user ||
        !password ||
        !from ||
        !['http:', 'https:'].includes(frontendUrl.protocol)
    ) {
        throw new Error('La configuración de SMTP o FRONTEND_URL está incompleta.');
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
