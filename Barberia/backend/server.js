
const express = require('express');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({
    path: path.join(__dirname, '.env')
});

// Importar las rutas
const serviciosRoutes = require('./rutas/servicios');
const empleadosRoutes = require('./rutas/empleados');
const usuariosRoutes = require('./rutas/usuarios');
const citasRoutes = require('./rutas/citas');
const autenticacionRoutes = require('./rutas/autenticacion');
const administracionRoutes = require('./rutas/administracion');
const contenidoRoutes = require('./rutas/contenido');
const barberosRoutes = require('./rutas/barberos');
const resenasRoutes = require('./rutas/resenas');
const notificacionesRoutes = require('./rutas/notificaciones');
const { startScheduledTasks } = require('./servicios/trabajosProgramados');
const db = require('./config/db');
const { autenticar } = require('./middleware/autenticacion');

// Inicializar Express
const app = express();
if (process.env.RENDER === 'true') {
    app.set('trust proxy', 1);
}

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
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
        return res.sendStatus(!origin || allowedFrontendOrigins.has(origin) ? 204 : 403);
    }

    next();
});

// Middleware para recibir datos JSON
app.use(express.json());
app.use(
    '/uploads/barberos',
    express.static(path.join(__dirname, 'uploads', 'barberos'), {
        dotfiles: 'deny',
        index: false,
        maxAge: '1d',
        setHeaders: (response) => response.setHeader('X-Content-Type-Options', 'nosniff')
    })
);

// Registrar las rutas
app.use('/api/servicios', serviciosRoutes);
app.use('/api/empleados', empleadosRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/citas', citasRoutes);
app.use('/api/auth', autenticacionRoutes);
app.use('/api/admin', administracionRoutes);
app.use('/api/barberos', barberosRoutes);
app.use('/api/resenas', resenasRoutes);
app.use('/api/notificaciones', notificacionesRoutes);
app.use('/api/contenido', contenidoRoutes);

app.use((error, req, res, next) => {
    if (error.type === 'entity.too.large') {
        return res.status(413).json({ mensaje: 'La imagen supera el límite de 4 MB.' });
    }
    return next(error);
});

// Ruta principal
app.get('/', (req, res) => {
    res.send('Servidor Backend funcionando correctamente');
});

// Endpoint protegido para comprobar sesiones autenticadas.
app.get('/api/protegida', autenticar, (req, res) => {
    res.status(200).json({
        mensaje: 'Acceso autorizado',
        usuario: req.usuario
    });
});

// Iniciar el servidor
const PORT = Number(process.env.PORT || 3000);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error('PORT debe ser un número entero entre 1 y 65535.');
}

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor escuchando en el puerto ${PORT}.`);
    startScheduledTasks(db);
});
