const test = require('node:test');
const assert = require('node:assert/strict');
const { validHourlyBlocks } = require('../servicios/bloqueos');

test('builds one-hour intervals from selected hours', () => {
    assert.deepEqual(
        validHourlyBlocks({
            fecha: '2099-12-11',
            horas: ['10:00', '09:00']
        }),
        [
            { fecha: '2099-12-11', hora_inicio: '09:00', hora_fin: '10:00' },
            { fecha: '2099-12-11', hora_inicio: '10:00', hora_fin: '11:00' }
        ]
    );
});

test('rejects duplicate, overlapping, invalid, and past hourly selections', () => {
    assert.equal(
        validHourlyBlocks({ fecha: '2099-12-11', horas: ['09:00', '09:00'] }),
        null
    );
    assert.equal(
        validHourlyBlocks({ fecha: '2099-12-11', horas: ['09:00', '09:30'] }),
        null
    );
    assert.equal(
        validHourlyBlocks({ fecha: '2099-12-11', horas: ['23:00'] }),
        null
    );
    assert.equal(
        validHourlyBlocks({ fecha: '2020-01-01', horas: ['09:00'] }),
        null
    );
});
