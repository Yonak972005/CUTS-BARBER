
const pool = require('./config/db');

async function probarConexion() {
    let connection;

    try {
        // Obtener una conexión del pool
        connection = await pool.getConnection();

        console.log('¡Conexión con MySQL exitosa!');

        // Comprobar a qué base de datos estamos conectados
        const [rows] = await connection.query(
            'SELECT DATABASE() AS baseDatos'
        );

        console.log('Base de datos:', rows[0].baseDatos);

    } catch (error) {

        console.error('Error al conectar con MySQL:');
        console.error(error.code || error.message);

    } finally {

        // Liberar la conexión
        if (connection) {
            connection.release();
        }

        await pool.end();
    }
}

probarConexion();
