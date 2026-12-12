const nodemailer = require('nodemailer');
const { OAuth2Client } = require('google-auth-library');

function createMailConfiguration() {
    const provider = process.env.MAIL_PROVIDER || 'smtp';
    const frontendUrl = new URL(
        process.env.FRONTEND_URL ||
        'http://127.0.0.1:5500/Barberia/Fronted/index.html'
    );

    if (!['http:', 'https:'].includes(frontendUrl.protocol)) {
        throw new Error('FRONTEND_URL debe ser una URL HTTP o HTTPS.');
    }

    if (provider === 'gmail') {
        const clientId = process.env.GMAIL_CLIENT_ID;
        const clientSecret = process.env.GMAIL_CLIENT_SECRET;
        const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
        const from = process.env.GMAIL_FROM;
        if (!clientId || !clientSecret || !refreshToken || !from) {
            throw new Error('La configuración de Gmail está incompleta.');
        }

        const oauthClient = new OAuth2Client(clientId, clientSecret);
        oauthClient.setCredentials({ refresh_token: refreshToken });
        const mimeTransport = nodemailer.createTransport({
            streamTransport: true,
            buffer: true,
            newline: 'windows'
        });

        return {
            from,
            frontendUrl,
            transporter: {
                async sendMail(message) {
                    let accessToken;
                    try {
                        ({ token: accessToken } = await oauthClient.getAccessToken());
                    } catch (error) {
                        const code = error.response?.data?.error;
                        const detail = typeof code === 'string' && /^[a-z_]+$/.test(code)
                            ? ` (${code})`
                            : '';
                        throw new Error(`No se pudo autorizar Gmail${detail}.`);
                    }
                    if (!accessToken) {
                        throw new Error('Google no devolvió un token de acceso para Gmail.');
                    }

                    const mime = await mimeTransport.sendMail(message);
                    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
                        method: 'POST',
                        headers: {
                            Authorization: `Bearer ${accessToken}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ raw: mime.message.toString('base64url') }),
                        signal: AbortSignal.timeout(15000)
                    });
                    if (!response.ok) {
                        throw new Error(`Gmail rechazó el correo (HTTP ${response.status}).`);
                    }
                    const result = await response.json();
                    if (typeof result.id !== 'string' || !result.id) {
                        throw new Error('Gmail devolvió una respuesta de envío inválida.');
                    }
                    return result;
                }
            }
        };
    }

    if (provider === 'resend') {
        const apiKey = process.env.RESEND_API_KEY;
        const from = process.env.RESEND_FROM;
        if (!apiKey || !from) {
            throw new Error('La configuración de Resend está incompleta.');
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
                    const result = await response.json();
                    if (typeof result.id !== 'string' || !result.id) {
                        throw new Error('Resend devolvió una respuesta de envío inválida.');
                    }
                    return result;
                }
            }
        };
    }

    if (provider !== 'smtp') {
        throw new Error(`Proveedor de correo no compatible: ${provider}`);
    }

    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT);
    const user = process.env.SMTP_USER;
    const password = process.env.SMTP_PASSWORD;
    const from = process.env.SMTP_FROM;
    if (
        !host ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535 ||
        !user ||
        !password ||
        !from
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
