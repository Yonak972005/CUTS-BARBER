const crypto = require('crypto');
const jwt = require('jsonwebtoken');

function passwordVersion(passwordHash) {
    return crypto.createHmac('sha256', process.env.JWT_SECRET)
        .update('cutsbarber:password:')
        .update(passwordHash)
        .digest('hex');
}

function createSessionToken(user, passwordHash) {
    return jwt.sign({
        id_usuario: user.id_usuario,
        id_rol: user.id_rol,
        password_version: passwordVersion(passwordHash)
    }, process.env.JWT_SECRET, { expiresIn: '30d' });
}

module.exports = { createSessionToken, passwordVersion };
