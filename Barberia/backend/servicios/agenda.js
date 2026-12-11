class AgendaValidationError extends Error {}

const SLOT_INTERVAL_MINUTES = 15;
const BOGOTA_UTC_OFFSET = '-05:00';

function bogotaTimestamp(value) {
    return new Date(`${value}:00${BOGOTA_UTC_OFFSET}`).getTime();
}

function parseDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }

    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
        parsed.getUTCFullYear() !== year ||
        parsed.getUTCMonth() !== month - 1 ||
        parsed.getUTCDate() !== day
    ) {
        return null;
    }

    return {
        value,
        weekday: parsed.getUTCDay()
    };
}

function parseDateTime(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
        return null;
    }

    const date = parseDate(value.slice(0, 10));
    const hour = Number(value.slice(11, 13));
    const minute = Number(value.slice(14, 16));
    if (!date || hour > 23 || minute > 59) {
        return null;
    }

    return {
        date: date.value,
        weekday: date.weekday,
        minuteOfDay: hour * 60 + minute,
        value,
        timestamp: bogotaTimestamp(value)
    };
}

function timeToMinutes(value) {
    const match = /^(\d{2}):(\d{2})/.exec(String(value));
    if (!match) {
        throw new AgendaValidationError('El horario del barbero no es válido.');
    }
    return Number(match[1]) * 60 + Number(match[2]);
}

function formatTime(minutes) {
    const hours = String(Math.floor(minutes / 60)).padStart(2, '0');
    const remainder = String(minutes % 60).padStart(2, '0');
    return `${hours}:${remainder}`;
}

async function getAvailableSlots(connection, options) {
    const parsedDate = parseDate(options.fecha);
    if (!parsedDate) {
        throw new AgendaValidationError('Selecciona una fecha válida.');
    }

    const [compatible] = await connection.execute(
        `SELECT s.duracion_minutos
        FROM servicios s
        INNER JOIN empleado_servicios es ON es.id_servicio = s.id_servicio
        INNER JOIN empleados e ON e.id_empleado = es.id_empleado
        WHERE s.id_servicio = ? AND s.activo = 1
            AND e.id_empleado = ? AND e.activo = 1
        LIMIT 1`,
        [options.id_servicio, options.id_empleado]
    );
    if (!compatible.length) {
        throw new AgendaValidationError('El barbero no atiende este servicio o no está activo.');
    }

    const duration = Number(compatible[0].duracion_minutos);
    const [schedules] = await connection.execute(
        `SELECT hora_inicio, hora_fin
        FROM horarios_empleados
        WHERE id_empleado = ? AND dia_semana = ?
        LIMIT 1`,
        [options.id_empleado, parsedDate.weekday]
    );
    if (!schedules.length) {
        return { duracion_minutos: duration, horarios: [] };
    }

    const opensAt = timeToMinutes(schedules[0].hora_inicio);
    const closesAt = timeToMinutes(schedules[0].hora_fin);
    if (closesAt <= opensAt || duration <= 0) {
        throw new AgendaValidationError('El horario o la duración configurados no son válidos.');
    }

    const dayStart = `${parsedDate.value} 00:00:00`;
    const [appointments] = await connection.execute(
        `SELECT id_cita,
            DATE_FORMAT(fecha_hora, '%Y-%m-%dT%H:%i') AS fecha_hora,
            duracion_minutos
        FROM citas
        WHERE id_empleado = ?
            AND estado <> 'CANCELADA'
            AND fecha_hora < DATE_ADD(?, INTERVAL 1 DAY)
            AND DATE_ADD(fecha_hora, INTERVAL duracion_minutos MINUTE) > ?`,
        [options.id_empleado, dayStart, dayStart]
    );
    const bookedRanges = appointments
        .filter((appointment) => Number(appointment.id_cita) !== Number(options.excluir_cita_id))
        .map((appointment) => {
            const startsAt = bogotaTimestamp(appointment.fecha_hora);
            return {
                startsAt,
                endsAt: startsAt + Number(appointment.duracion_minutos) * 60000
            };
        });

    const [blocks] = await connection.execute(
        `SELECT TIME_FORMAT(hora_inicio, '%H:%i') AS hora_inicio,
            TIME_FORMAT(hora_fin, '%H:%i') AS hora_fin
        FROM bloqueos_horarios
        WHERE id_empleado = ? AND fecha = ?`,
        [options.id_empleado, parsedDate.value]
    );
    const blockedRanges = blocks.map((block) => ({
        startsAt: bogotaTimestamp(`${parsedDate.value}T${block.hora_inicio}`),
        endsAt: bogotaTimestamp(`${parsedDate.value}T${block.hora_fin}`)
    }));

    const slots = [];
    for (
        let startMinute = opensAt;
        startMinute + duration <= closesAt;
        startMinute += SLOT_INTERVAL_MINUTES
    ) {
        const time = formatTime(startMinute);
        const startsAt = bogotaTimestamp(`${parsedDate.value}T${time}`);
        if (!options.incluir_pasadas && startsAt <= Date.now()) {
            continue;
        }

        const endsAt = startsAt + duration * 60000;
        const overlaps = bookedRanges.some(
            (range) => range.startsAt < endsAt && startsAt < range.endsAt
        ) || blockedRanges.some(
            (range) => range.startsAt < endsAt && startsAt < range.endsAt
        );
        if (!overlaps) {
            slots.push(time);
        }
    }

    return { duracion_minutos: duration, horarios: slots };
}

async function assertSlotAvailable(connection, options) {
    const parsedDateTime = parseDateTime(options.fecha_hora);
    if (!parsedDateTime) {
        throw new AgendaValidationError('Selecciona una fecha y hora válidas.');
    }
    if (!options.incluir_pasadas && parsedDateTime.timestamp <= Date.now()) {
        throw new AgendaValidationError('La cita debe ser en el futuro.');
    }

    const availability = await getAvailableSlots(connection, {
        fecha: parsedDateTime.date,
        id_servicio: options.id_servicio,
        id_empleado: options.id_empleado,
        incluir_pasadas: options.incluir_pasadas,
        excluir_cita_id: options.excluir_cita_id
    });
    const requestedTime = options.fecha_hora.slice(11, 16);
    if (!availability.horarios.includes(requestedTime)) {
        throw new AgendaValidationError(
            'Ese horario ya no está disponible o no cabe dentro del horario del barbero.'
        );
    }
    return availability.duracion_minutos;
}

module.exports = {
    AgendaValidationError,
    assertSlotAvailable,
    getAvailableSlots,
    parseDate,
    parseDateTime
};
