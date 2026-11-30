const express = require('express');

// Importar las rutas de servicios
const serviciosRoutes = require('./rutas/servicios');

// Inicializar Express
const app = express();

// Middleware para recibir datos JSON
app.use(express.json());

// Registrar las rutas
app.use('/api/servicios', serviciosRoutes);

// Ruta principal
app.get('/', (req, res) => {
    res.send('Servidor Backend funcionando correctamente');
});

// Iniciar el servidor
const PORT = 3000;

app.listen(PORT, () => {
    console.log(`Servidor funcionando en http://localhost:${PORT}`);
});
