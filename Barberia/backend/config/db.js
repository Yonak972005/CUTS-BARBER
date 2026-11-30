const mysql = require('mysql2/promise');
const dotenv = require('dotenv');
const path = require('path');

// Cargar las variables de entorno desde backend/.env
dotenv.config({
    path: path.join(__dirname, '../.env')
});

// Crear el pool de conexiones
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Exportar la conexión para utilizarla en otras partes
module.exports = pool;