const webPush = require('web-push');

function getPushConfiguration() {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;

    if (!publicKey || !privateKey || !subject) {
        throw new Error('Configura VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT.');
    }

    if (!/^mailto:\S+@\S+$/.test(subject) && !/^https:\/\/\S+$/.test(subject)) {
        throw new Error('VAPID_SUBJECT debe ser un correo mailto: o una URL HTTPS.');
    }

    webPush.setVapidDetails(subject, publicKey, privateKey);
    return { publicKey, webPush };
}

module.exports = { getPushConfiguration };
