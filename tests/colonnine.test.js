'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Stato mock configurabile per il pool PostgreSQL
const dbState = {
    queries: [],
    chargerExists: true,
    consensusRow: {
        voti_aperto: '0',
        voti_chiuso: '0',
        media_coda: null
    },
    nearbyRows: [
        {
            id: 42,
            id_pun: 'IT*F2X*LOC001',
            tipo: 'ev',
            nome: 'Free To X Area Secchia Ovest',
            operatore: 'Free To X',
            indirizzo: 'A1 km 156',
            comune: 'Modena',
            provincia: 'Modena',
            potenza_max_kw: 300,
            fascia_potenza: 'Ultra-Fast',
            punti_ricarica: 4,
            connettori: [{ tipo: 'CCS2', kw: 300, corrente: 'DC', count: 4 }],
            orario_apertura: 'Aperto 24/7',
            autostradale: true,
            stato: 'aperto',
            livello_coda: 0,
            conferme: 2,
            lat: 44.66,
            lon: 10.91,
            distanza_m: 1200,
            ultima_foto: null
        }
    ],
    detailRow: {
        id: 42,
        id_pun: 'IT*F2X*LOC001',
        tipo: 'ev',
        nome: 'Free To X Area Secchia Ovest',
        operatore: 'Free To X',
        indirizzo: 'A1 km 156',
        comune: 'Modena',
        provincia: 'Modena',
        potenza_max_kw: 300,
        fascia_potenza: 'Ultra-Fast',
        punti_ricarica: 4,
        connettori: [{ tipo: 'CCS2', kw: 300, corrente: 'DC', count: 4 }],
        orario_apertura: 'Aperto 24/7',
        autostradale: true,
        stato: 'aperto',
        livello_coda: 0,
        conferme: 2,
        lat: 44.66,
        lon: 10.91,
        ultima_foto: '/api/colonnine/foto/ev_report_1700000000000_abcd1234.webp'
    },
    routeRows: [
        {
            id: 42,
            tipo: 'ev',
            nome: 'Free To X Area Secchia Ovest',
            operatore: 'Free To X',
            potenza_max_kw: 300,
            fascia_potenza: 'Ultra-Fast',
            punti_ricarica: 4,
            connettori: [{ tipo: 'CCS2', kw: 300, corrente: 'DC', count: 4 }],
            orario_apertura: 'Aperto 24/7',
            autostradale: true,
            stato: 'aperto',
            lat: 44.66,
            lon: 10.91,
            progress_m: 150000,
            dist_tracciato_m: 120
        }
    ]
};

function handleSqlQuery(sql, params = []) {
    dbState.queries.push({ sql, params });
    const text = String(sql).trim();

    if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(text)) {
        return { rows: [], rowCount: 0 };
    }
    if (text.includes('SELECT id FROM colonnine_ev')) {
        return { rows: dbState.chargerExists ? [{ id: params[0] }] : [], rowCount: dbState.chargerExists ? 1 : 0 };
    }
    if (text.includes('INSERT INTO segnalazioni_colonnine')) {
        return { rows: [], rowCount: 1 };
    }
    if (text.includes('FROM segnalazioni_colonnine') && text.includes('voti_aperto')) {
        return { rows: [dbState.consensusRow], rowCount: 1 };
    }
    if (text.includes('UPDATE colonnine_ev')) {
        return { rows: [], rowCount: 1 };
    }
    if (text.includes('FROM colonnine_ev c') && text.includes('ST_DWithin') && !text.includes('route_metrics')) {
        return { rows: dbState.nearbyRows, rowCount: dbState.nearbyRows.length };
    }
    if (text.includes('FROM colonnine_ev c') && text.includes('WHERE c.id = $1')) {
        return { rows: dbState.detailRow ? [dbState.detailRow] : [], rowCount: dbState.detailRow ? 1 : 0 };
    }
    if (text.includes('FROM colonnine_ev c') && text.includes('route_metrics')) {
        return { rows: dbState.routeRows, rowCount: dbState.routeRows.length };
    }
    return { rows: [], rowCount: 0 };
}

const mockPool = {
    query: async (sql, params) => handleSqlQuery(sql, params),
    connect: async () => ({
        query: async (sql, params) => handleSqlQuery(sql, params),
        release: () => {}
    }),
    on: () => {}
};

// Inietta mock del pool prima di caricare Express app
const dbPath = require.resolve('../server/db');
require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: mockPool
};

const app = require('../server/index');
const {
    parseCsvLine,
    parsePowerKw,
    decodeOperator,
    normalizeConnectorStandard,
    aggregateEvRows
} = require('../server/scripts/importColonnineEv');

const ROOT = path.join(__dirname, '..');

let server;
let baseUrl;

test.before(async () => {
    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
});

test.after(async () => {
    if (server) {
        await new Promise((resolve) => server.close(resolve));
    }
});

test.beforeEach(() => {
    dbState.queries = [];
    dbState.chargerExists = true;
    dbState.consensusRow = {
        voti_aperto: '0',
        voti_chiuso: '0',
        media_coda: null
    };
    dbState.detailRow = {
        id: 42,
        id_pun: 'IT*F2X*LOC001',
        tipo: 'ev',
        nome: 'Free To X Area Secchia Ovest',
        operatore: 'Free To X',
        indirizzo: 'A1 km 156',
        comune: 'Modena',
        provincia: 'Modena',
        potenza_max_kw: 300,
        fascia_potenza: 'Ultra-Fast',
        punti_ricarica: 4,
        connettori: [{ tipo: 'CCS2', kw: 300, corrente: 'DC', count: 4 }],
        orario_apertura: 'Aperto 24/7',
        autostradale: true,
        stato: 'aperto',
        livello_coda: 0,
        conferme: 2,
        lat: 44.66,
        lon: 10.91,
        ultima_foto: '/api/colonnine/foto/ev_report_1700000000000_abcd1234.webp'
    };
});

test('Importer EV: helper parsing e aggregazione PUN per location', () => {
    assert.deepEqual(
        parseCsvLine('a,"b,c","d""e",123'),
        ['a', 'b,c', 'd"e', '123']
    );

    assert.equal(parsePowerKw('150000'), 150);
    assert.equal(parsePowerKw('7400'), 7.4);
    assert.equal(parsePowerKw('22000; 300000'), 300);
    assert.equal(parsePowerKw(null), 22);

    assert.equal(decodeOperator('IT*F2X*E001', 'Stazione'), 'Free To X');
    assert.equal(decodeOperator('IT*ENX*E001', 'Via Roma'), 'Enel X Way');
    assert.equal(decodeOperator('', 'Area Tesla Supercharger'), 'Tesla Supercharger');
    assert.equal(decodeOperator('UNKNOWN', 'Parcheggio Centro'), 'Ricarica EV');

    assert.deepEqual(
        normalizeConnectorStandard('IEC_62196_T2_COMBO, IEC_62196_T2'),
        ['CCS2', 'Type 2']
    );

    const header = [
        'stato_di_pubblicazione',
        'latitudine_evse',
        'longitudine_evse',
        'id_location',
        'nome_location',
        'id_evse',
        'indirizzo',
        'comune',
        'provincia',
        'orario_d_apertura',
        'potenza_erogabile',
        'tipologia_di_alimentazione',
        'standard_del_connettore',
        'numero_connettori'
    ].join(',');

    const lines = [
        header,
        'PUBLISHED,44.66,10.91,LOC-1,Area Secchia Ovest,IT*F2X*E1,A1 km 156,Modena,Modena,24/7,300000,DC,IEC_62196_T2_COMBO,2',
        'PUBLISHED,44.66,10.91,LOC-1,Area Secchia Ovest,IT*F2X*E2,A1 km 156,Modena,Modena,24/7,50000,DC,CHADEMO,1',
        'DRAFT,44.66,10.91,LOC-2,Bozza,IT*ENX*E9,Via Test,Modena,Modena,24/7,22000,AC,IEC_62196_T2,1',
        'PUBLISHED,10.0,10.0,LOC-3,Fuori Italia,IT*ENX*E8,Mare,Nessuno,XX,24/7,22000,AC,IEC_62196_T2,1'
    ];

    const aggregated = aggregateEvRows(lines);
    assert.equal(aggregated.length, 1);
    const station = aggregated[0];
    assert.equal(station.id_pun, 'LOC-1');
    assert.equal(station.operatore, 'Free To X');
    assert.equal(station.potenza_max_kw, 300);
    assert.equal(station.fascia_potenza, 'Ultra-Fast');
    assert.equal(station.punti_ricarica, 2);
    assert.equal(station.autostradale, true);
    assert.deepEqual(station.connettori, [
        { tipo: 'CCS2', kw: 300, corrente: 'DC', count: 2 },
        { tipo: 'CHAdeMO', kw: 50, corrente: 'DC', count: 1 }
    ]);
});

test('GET /api/colonnine/vicine: valida coordinate, raggio, min_kw, solo_aperti ed escape LIKE', async () => {
    const badCoord = await fetch(`${baseUrl}/api/colonnine/vicine?lat=41.9abc&lon=12.5`);
    assert.equal(badCoord.status, 400);

    const outOfItaly = await fetch(`${baseUrl}/api/colonnine/vicine?lat=10&lon=10`);
    assert.equal(outOfItaly.status, 400);

    const badRadius = await fetch(`${baseUrl}/api/colonnine/vicine?lat=44.6&lon=10.9&raggio=0`);
    assert.equal(badRadius.status, 400);

    const okRes = await fetch(`${baseUrl}/api/colonnine/vicine?lat=44.66&lon=10.91&raggio=5000&solo_aperti=true&min_kw=50&q=100%25_ev`);
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.totale, 1);
    assert.equal(body.colonnine[0].tipo, 'ev');

    const selectQ = dbState.queries.find((q) => q.sql.includes('FROM colonnine_ev c') && q.sql.includes('ST_DWithin'));
    assert.ok(selectQ);
    assert.ok(selectQ.sql.includes("(c.stato IS NULL OR c.stato <> 'chiuso')"));
    assert.ok(selectQ.sql.includes('c.potenza_max_kw >='));
    assert.ok(selectQ.params.includes(50));
    assert.ok(selectQ.params.includes('%100\\%\\_ev%'));
});

test('GET /api/colonnine/:id: valida ID, 404 su assenza e campi EV completi', async () => {
    const badId = await fetch(`${baseUrl}/api/colonnine/abc`);
    assert.equal(badId.status, 400);

    const zeroId = await fetch(`${baseUrl}/api/colonnine/0`);
    assert.equal(zeroId.status, 400);

    dbState.detailRow = null;
    const notFound = await fetch(`${baseUrl}/api/colonnine/999999`);
    assert.equal(notFound.status, 404);

    dbState.detailRow = {
        id: 42,
        tipo: 'ev',
        nome: 'Free To X Area Secchia Ovest',
        operatore: 'Free To X',
        punti_ricarica: 4,
        orario_apertura: 'Aperto 24/7',
        connettori: [{ tipo: 'CCS2', kw: 300, corrente: 'DC', count: 4 }],
        ultima_foto: '/api/colonnine/foto/ev_report_1700000000000_abcd1234.webp'
    };

    const okRes = await fetch(`${baseUrl}/api/colonnine/42`);
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.tipo, 'ev');
    assert.equal(body.punti_ricarica, 4);
    assert.equal(body.orario_apertura, 'Aperto 24/7');
    assert.equal(body.ultima_foto, '/api/colonnine/foto/ev_report_1700000000000_abcd1234.webp');
    assert.equal(body.connettori[0].tipo, 'CCS2');
});

test('GET /api/colonnine/foto/:filename: rifiuta filename non conforme', async () => {
    const badFile = await fetch(`${baseUrl}/api/colonnine/foto/evil_name%25.webp`);
    assert.equal(badFile.status, 400);
});

test('POST /api/colonnine/percorso: valida LineString, autonomia, preferenza e filtra SQL per min_kw e solo_autostrada', async () => {
    const badGeo = await fetch(`${baseUrl}/api/colonnine/percorso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geojson: { type: 'Point', coordinates: [12, 41] } })
    });
    assert.equal(badGeo.status, 400);

    const validLine = {
        type: 'LineString',
        coordinates: [[12.49, 41.90], [11.25, 43.77]]
    };

    const badAutonomy = await fetch(`${baseUrl}/api/colonnine/percorso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geojson: validLine, autonomia_km: 10 })
    });
    assert.equal(badAutonomy.status, 400);

    const badPref = await fetch(`${baseUrl}/api/colonnine/percorso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geojson: validLine, autonomia_km: 250, preferenza: 'invalida' })
    });
    assert.equal(badPref.status, 400);

    const okRes = await fetch(`${baseUrl}/api/colonnine/percorso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            geojson: validLine,
            autonomia_km: 300,
            preferenza: 'solo_autostrada',
            min_kw: 50
        })
    });
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.totale, 1);
    assert.equal(body.colonnine[0].tipo, 'ev');

    const routeQuery = dbState.queries.find((q) => q.sql.includes('route_metrics'));
    assert.ok(routeQuery);
    assert.ok(routeQuery.sql.includes('AND c.autostradale = true'));
    assert.ok(routeQuery.sql.includes('AND c.potenza_max_kw >='));
    assert.ok(routeQuery.params.includes(50));
});

test('POST /api/colonnine/segnalazioni: valida tipi EV, sanitizza dettagli, aggiorna consenso e posizione_errata', async () => {
    const badType = await fetch(`${baseUrl}/api/colonnine/segnalazioni`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.1.0.1' },
        body: JSON.stringify({ colonnina_id: 42, tipo_segnalazione: 'carburante_esaurito' })
    });
    assert.equal(badType.status, 400);

    dbState.chargerExists = false;
    const missing = await fetch(`${baseUrl}/api/colonnine/segnalazioni`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.1.0.2' },
        body: JSON.stringify({ colonnina_id: 999999, tipo_segnalazione: 'stato', dettagli: { stato: 'aperto' } })
    });
    assert.equal(missing.status, 404);

    dbState.chargerExists = true;
    dbState.consensusRow = {
        voti_aperto: '0',
        voti_chiuso: '1',
        media_coda: null
    };

    const statusRes = await fetch(`${baseUrl}/api/colonnine/segnalazioni`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.1.0.3' },
        body: JSON.stringify({
            colonnina_id: 42,
            tipo_segnalazione: 'stato',
            dettagli: { stato: 'chiuso', livello: 'bad', foto_url: '/fake.png' }
        })
    });
    assert.equal(statusRes.status, 201);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.consenso.stato, 'chiuso');
    assert.equal(statusBody.foto_url, null);

    const insertReport = dbState.queries.find((q) => q.sql.includes('INSERT INTO segnalazioni_colonnine'));
    const savedDetails = JSON.parse(insertReport.params[2]);
    assert.equal(savedDetails.stato, 'chiuso');
    assert.equal(savedDetails.livello, undefined);
    assert.equal(savedDetails.foto_url, undefined);

    dbState.queries = [];
    const wrongPosRes = await fetch(`${baseUrl}/api/colonnine/segnalazioni`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.1.0.4' },
        body: JSON.stringify({ colonnina_id: 42, tipo_segnalazione: 'posizione_errata' })
    });
    assert.equal(wrongPosRes.status, 201);
    const updateWrongPos = dbState.queries.find((q) => q.sql.includes('segnalazioni_errore = segnalazioni_errore + 1'));
    assert.ok(updateWrongPos);
});

test('Frontend EV: asset /ev-default.svg, opzione elettrico in index.html e campi coerenti in app.js', () => {
    assert.ok(fs.existsSync(path.join(ROOT, 'public/ev-default.svg')), 'Manca public/ev-default.svg');

    const indexHtml = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
    assert.ok(indexHtml.includes('data-val="elettrico"'), 'Manca opzione elettrico nel dropdown carburanti');
    assert.ok(indexHtml.includes('<option value="elettrico">'), 'Manca opzione elettrico nelle select UI');

    const appJs = fs.readFileSync(path.join(ROOT, 'public/js/app.js'), 'utf8');
    assert.ok(appJs.includes('punti_ricarica'), 'app.js deve leggere punti_ricarica');
    assert.ok(appJs.includes('orario_apertura'), 'app.js deve leggere orario_apertura');
    assert.equal(appJs.includes('num_prese'), false, 'Trovato campo errato num_prese in app.js');
    assert.equal(appJs.includes('d.accesso'), false, 'Trovato campo errato d.accesso in app.js');
});
