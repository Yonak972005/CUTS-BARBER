const { parseDateTime } = require('./agenda');

function validBlock(values) {
    const fecha = typeof values?.fecha === 'string' ? values.fecha : '';
    const horaInicio = typeof values?.hora_inicio === 'string' ? values.hora_inicio : '';
    const horaFin = typeof values?.hora_fin === 'string' ? values.hora_fin : '';
    const start = parseDateTime(`${fecha}T${horaInicio}`);
    const end = parseDateTime(`${fecha}T${horaFin}`);
    if (
        !start ||
        !end ||
        horaInicio >= horaFin ||
        start.timestamp <= Date.now()
    ) {
        return null;
    }

    return { fecha, hora_inicio: horaInicio, hora_fin: horaFin };
}

function validHourlyBlocks(values) {
    const fecha = typeof values?.fecha === 'string' ? values.fecha : '';
    const hours = values?.horas;
    if (!Array.isArray(hours) || hours.length === 0 || hours.length > 24) {
        return null;
    }

    const uniqueHours = new Set();
    const blocks = [];
    for (const hour of hours) {
        if (typeof hour !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hour)) {
            return null;
        }
        const [startHour, startMinute] = hour.split(':').map(Number);
        const endMinute = startHour * 60 + startMinute + 60;
        if (endMinute > 23 * 60 + 59 || uniqueHours.has(hour)) {
            return null;
        }
        uniqueHours.add(hour);

        const horaFin = `${String(Math.floor(endMinute / 60)).padStart(2, '0')}:${String(endMinute % 60).padStart(2, '0')}`;
        const block = validBlock({
            fecha,
            hora_inicio: hour,
            hora_fin: horaFin
        });
        if (!block) {
            return null;
        }
        blocks.push(block);
    }

    blocks.sort((first, second) => first.hora_inicio.localeCompare(second.hora_inicio));
    for (let index = 1; index < blocks.length; index += 1) {
        if (blocks[index - 1].hora_fin > blocks[index].hora_inicio) {
            return null;
        }
    }
    return blocks;
}

module.exports = {
    validBlock,
    validHourlyBlocks
};
