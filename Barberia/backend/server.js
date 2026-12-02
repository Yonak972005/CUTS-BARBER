
const express = require('express');

// Importar las rutas
const serviciosRoutes = require('./rutas/servicios');
const empleadosRoutes = require('./rutas/empleados');
const usuariosRoutes = require('./rutas/usuarios');
const citasRoutes = require('./rutas/citas');
const autenticacionRoutes = require('./rutas/autenticacion');

// Inicializar Express
const app = express();

const allowedFrontendOrigins = new Set(
    (process.env.FRONTEND_ORIGINS || 'http://127.0.0.1:5500,http://localhost:5500')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
);

app.use((req, res, next) => {
    const origin = req.get('Origin');

    if (origin && allowedFrontendOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
        return res.sendStatus(!origin || allowedFrontendOrigins.has(origin) ? 204 : 403);
    }

    next();
});

// Middleware para recibir datos JSON
app.use(express.json());

// Registrar las rutas
app.use('/api/servicios', serviciosRoutes);
app.use('/api/empleados', empleadosRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/citas', citasRoutes);
app.use('/api/auth', autenticacionRoutes);

// Ruta principal
app.get('/', (req, res) => {
    res.send('Servidor Backend funcionando correctamente');
});

// RUTA PROTEGIDA DE PRUEBA
app.get('/api/protegida', (req, res) => {

    // Obtener el token del encabezado Authorization
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            mensaje: 'No se proporcionó un token válido'
        });
    }

    const token = authHeader.split(' ')[1];

    try {
        // Verificar el token
        const usuario = require('jsonwebtoken').verify(
            token,
            process.env.JWT_SECRET
        );

        res.status(200).json({
            mensaje: 'Acceso autorizado',
            usuario
        });

    } catch (error) {
        return res.status(401).json({
            mensaje: 'Token inválido o vencido'
        });
    }
});

// Iniciar el servidor
const PORT = 3000;

app.listen(PORT, () => {
    console.log(`Servidor funcionando en http://localhost:${PORT}`);
});
