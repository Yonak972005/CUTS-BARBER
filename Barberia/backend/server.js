
const express = require('express');
const path = require('path');

// Importar las rutas
const serviciosRoutes = require('./rutas/servicios');
const empleadosRoutes = require('./rutas/empleados');
const usuariosRoutes = require('./rutas/usuarios');
const citasRoutes = require('./rutas/citas');
const autenticacionRoutes = require('./rutas/autenticacion');
const administracionRoutes = require('./rutas/administracion');
const contenidoRoutes = require('./rutas/contenido');
const barberosRoutes = require('./rutas/barberos');
const { autenticar } = require('./middleware/autenticacion');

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
const PORT = 3000;

app.listen(PORT, () => {
    console.log(`Servidor funcionando en http://localhost:${PORT}`);
});
