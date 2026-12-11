const test = require('node:test');
const assert = require('node:assert/strict');
const {
    AgendaValidationError,
    assertSlotAvailable,
    getAvailableSlots
} = require('../servicios/agenda');

function createConnection(blocks) {
    return {
        async execute(query) {
            if (query.includes('FROM servicios')) {
                return [[{ duracion_minutos: 30 }], []];
            }
            if (query.includes('FROM horarios_empleados')) {
                return [[{ hora_inicio: '09:00', hora_fin: '12:00' }], []];
            }
            if (query.includes('FROM citas')) {
                return [[], []];
            }
            if (query.includes('FROM bloqueos_horarios')) {
                return [blocks, []];
            }
            throw new Error(`Unexpected query: ${query}`);
        }
    };
}

test('availability omits appointment slots overlapping a barber time block', async () => {
    const availability = await getAvailableSlots(createConnection([
        { hora_inicio: '10:00', hora_fin: '11:00' }
    ]), {
        fecha: '2099-01-02',
        id_servicio: 1,
        id_empleado: 1
    });

    assert.deepEqual(availability.horarios, [
        '09:00',
        '09:15',
        '09:30',
        '11:00',
        '11:15',
        '11:30'
    ]);
});

test('booking validation rejects a time blocked by the barber', async () => {
    await assert.rejects(
        assertSlotAvailable(createConnection([
            { hora_inicio: '10:00', hora_fin: '11:00' }
        ]), {
            fecha_hora: '2099-01-02T10:00',
            id_servicio: 1,
            id_empleado: 1
        }),
        AgendaValidationError
    );
});
