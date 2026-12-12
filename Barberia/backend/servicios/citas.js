async function resetChangedAppointmentReminders(connection, appointmentId, values) {
    await connection.execute(
        `UPDATE citas SET recordatorio_email_enviado_en = NULL,
            recordatorio_email_intentado_en = NULL,
            recordatorio_push_enviado_en = NULL,
            recordatorio_push_intentado_en = NULL
        WHERE id_cita = ? AND NOT (
            id_usuario <=> ? AND id_servicio <=> ? AND id_empleado <=> ? AND fecha_hora <=> ?
        )`,
        [appointmentId, values.id_usuario, values.id_servicio, values.id_empleado, values.fecha_hora]
    );
}

async function finalizeCompletedAppointment(connection, appointmentId) {
    const [appointments] = await connection.execute(
        `SELECT c.id_cita, c.id_usuario, c.id_empleado, c.id_servicio, u.id_rol,
            c.fecha_hora, u.nombre AS cliente_nombre, e.nombre AS barbero_nombre,
            s.nombre AS servicio_nombre
        FROM citas c
        INNER JOIN usuarios u ON u.id_usuario = c.id_usuario
        INNER JOIN empleados e ON e.id_empleado = c.id_empleado
        INNER JOIN servicios s ON s.id_servicio = c.id_servicio
        WHERE c.id_cita = ? AND c.estado = 'COMPLETADA'
        LIMIT 1 FOR UPDATE`,
        [appointmentId]
    );
    const appointment = appointments[0];
    if (!appointment) {
        throw new Error('No se encontró la cita completada para procesar.');
    }

    if (Number(appointment.id_rol) === 4) {
        await connection.execute(
            `UPDATE usuarios
            SET ultimo_corte_en = GREATEST(COALESCE(ultimo_corte_en, ?), ?)
            WHERE id_usuario = ?`,
            [appointment.fecha_hora, appointment.fecha_hora, appointment.id_usuario]
        );
        await connection.execute(
            `INSERT INTO resenas
                (id_cita_origen, id_usuario, id_empleado, id_servicio,
                    cliente_nombre, barbero_nombre, servicio_nombre, fecha_corte)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE id_resena = id_resena`,
            [
                appointment.id_cita,
                appointment.id_usuario,
                appointment.id_empleado,
                appointment.id_servicio,
                appointment.cliente_nombre,
                appointment.barbero_nombre,
                appointment.servicio_nombre,
                appointment.fecha_hora
            ]
        );
    }
    const [deleted] = await connection.execute(
        `DELETE FROM citas
        WHERE id_cita = ? AND estado = 'COMPLETADA'`,
        [appointment.id_cita]
    );
    if (deleted.affectedRows !== 1) {
        throw new Error('No se pudo retirar la cita completada de la agenda.');
    }
}

module.exports = { finalizeCompletedAppointment, resetChangedAppointmentReminders };
