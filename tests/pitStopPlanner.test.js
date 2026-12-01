'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { planPitStops } = require('../server/services/pitStopPlanner');

test('planPitStops: valida input null, stations non array e fuel non valido', () => {
    assert.throws(() => planPitStops(null), TypeError);
    assert.throws(() => planPitStops({ stations: 'invalid', fuel: 'benzina', autonomyKm: 300 }), TypeError);
    assert.throws(() => planPitStops({ stations: [], fuel: 'cherosene', autonomyKm: 300 }), TypeError);
    assert.throws(() => planPitStops({ stations: [], fuel: 123, autonomyKm: 300 }), TypeError);
});

test('planPitStops: valida autonomyKm ai limiti (49, 1501, NaN) e accetta estremi 50 e 1500', () => {
    assert.throws(() => planPitStops({ stations: [], fuel: 'benzina', autonomyKm: 49 }), RangeError);
    assert.throws(() => planPitStops({ stations: [], fuel: 'benzina', autonomyKm: 1501 }), RangeError);
    assert.throws(() => planPitStops({ stations: [], fuel: 'benzina', autonomyKm: Number.NaN }), RangeError);

    const minRes = planPitStops({ stations: [], fuel: 'BENZINA', autonomyKm: 50 });
    assert.deepEqual(minRes.candidates, []);
    assert.deepEqual(minRes.recommendations, []);

    const maxRes = planPitStops({ stations: [], fuel: 'gpl', autonomyKm: 1500 });
    assert.equal(maxRes.window.start_km, 1420);
    assert.equal(maxRes.window.end_km, 1490);
});

test('planPitStops: privilegia la finestra sicura, scarta stazioni non valide e ordina per score/prezzo', () => {
    const stations = [
        // Fuori finestra sicura ma più economica
        { id: 1, progress_m: 100000, benzina_disponibile: true, prezzo_benzina: 1.65, livello_coda: 0 },
        // In finestra sicura (120-190 km per autonomia 200), più cara
        { id: 2, progress_m: 150000, benzina_disponibile: true, prezzo_benzina: 1.90, livello_coda: 0 },
        // In finestra sicura, più economica della 2
        { id: 3, progress_m: 150000, benzina_disponibile: true, prezzo_benzina: 1.72, livello_coda: 0 },
        // Corner case da scartare: progress_m negativo, prezzo 0, carburante non disponibile
        { id: 4, progress_m: -50, benzina_disponibile: true, prezzo_benzina: 1.50 },
        { id: 5, progress_m: 150000, benzina_disponibile: false, prezzo_benzina: 1.50 },
        { id: 6, progress_m: 150000, benzina_disponibile: true, prezzo_benzina: 0 }
    ];

    const res = planPitStops({
        stations,
        fuel: 'benzina',
        autonomyKm: 200
    });

    assert.equal(res.window.start_km, 120);
    assert.equal(res.window.end_km, 190);
    assert.equal(res.candidates.length, 3);
    assert.equal(res.recommendations.length, 3);
    assert.equal(res.recommendations[0].id, 3);
    assert.equal(res.recommendations[0].safe_zone, true);
    assert.equal(res.recommendations[1].id, 2);
    assert.equal(res.recommendations[2].id, 1);
    assert.equal(res.recommendations[2].safe_zone, false);
});

test('planPitStops: esegue clamping sicuro di options (maxResults e buffer)', () => {
    const stations = [
        { id: 1, progress_m: 100000, diesel_disponibile: true, prezzo_diesel: 1.70 },
        { id: 2, progress_m: 110000, diesel_disponibile: true, prezzo_diesel: 1.75 }
    ];

    const resZeroMax = planPitStops({
        stations,
        fuel: 'diesel',
        autonomyKm: 200,
        options: { maxResults: 0, reserveBufferKm: 500, safeWindowStartOffsetKm: 40 }
    });

    assert.equal(resZeroMax.recommendations.length, 1);
    assert.ok(resZeroMax.window.start_km <= resZeroMax.window.end_km);
});
