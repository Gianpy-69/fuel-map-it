'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// Stato mock configurabile per il pool PostgreSQL
const dbState = {
    queries: [],
    stationExists: true,
    consensusRow: {
        voti_aperto: '0',
        voti_chiuso: '0',
        voti_no_benzina: '0',
        voti_no_diesel: '0',
        media_coda: null,
        totale_segnalazioni_recenti: '1'
    },
    statoUpdateRowCount: 1,
    nearbyRows: [],
    stationDetailRow: {
        id: 6119,
        nome: 'EnerGas',
        bandiera: 'EnerGas',
        lat: 40.82,
        lon: 14.21,
        stato: 'aperto',
        prezzo_benzina: '1.989',
        ultima_foto: '/api/segnalazioni/foto/report_1700000000000_abcd1234.webp'
    },
    routeRows: [
        {
            id: 101,
            nome: 'Q8 Autostrada',
            stato: null,
            gpl_disponibile: true,
            prezzo_gpl: '0.719',
            progress_m: 120000,
            dist_tracciato_m: 200
        }
    ]
};

function handleSqlQuery(sql, params = []) {
    dbState.queries.push({ sql, params });
    const text = String(sql).trim();

    if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(text)) {
        return { rows: [], rowCount: 0 };
    }
    if (text.includes('SELECT id FROM distributori')) {
        return { rows: dbState.stationExists ? [{ id: params[0] }] : [], rowCount: dbState.stationExists ? 1 : 0 };
    }
    if (text.includes('INSERT INTO segnalazioni_utenti')) {
        return { rows: [], rowCount: 1 };
    }
    if (text.includes('FROM segnalazioni_utenti') && text.includes('voti_aperto')) {
        return { rows: [dbState.consensusRow], rowCount: 1 };
    }
    if (text.startsWith('UPDATE stato_operativo')) {
        return { rows: [], rowCount: dbState.statoUpdateRowCount };
    }
    if (text.includes('INSERT INTO stato_operativo')) {
        return { rows: [], rowCount: 1 };
    }
    if (text.includes('INSERT INTO feedback_utenti')) {
        return { rows: [], rowCount: 1 };
    }
    if (text.includes('FROM distributori d') && text.includes('ST_DWithin') && !text.includes('route_metrics')) {
        return { rows: dbState.nearbyRows, rowCount: dbState.nearbyRows.length };
    }
    if (text.includes('FROM distributori d') && text.includes('WHERE d.id = $1')) {
        return { rows: dbState.stationDetailRow ? [dbState.stationDetailRow] : [], rowCount: dbState.stationDetailRow ? 1 : 0 };
    }
    if (text.includes('route_metrics')) {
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

// Inietta mock del pool prima di caricare app ed endpoint
const dbPath = require.resolve('../server/db');
require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: mockPool
};

const app = require('../server/index');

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
    dbState.stationExists = true;
    dbState.statoUpdateRowCount = 1;
    dbState.consensusRow = {
        voti_aperto: '0',
        voti_chiuso: '0',
        voti_no_benzina: '0',
        voti_no_diesel: '0',
        media_coda: null,
        totale_segnalazioni_recenti: '1'
    };
    dbState.stationDetailRow = {
        id: 6119,
        nome: 'EnerGas',
        bandiera: 'EnerGas',
        lat: 40.82,
        lon: 14.21,
        stato: 'aperto',
        prezzo_benzina: '1.989',
        ultima_foto: '/api/segnalazioni/foto/report_1700000000000_abcd1234.webp'
    };
});

test('Health, CSP, /sw.js Cache-Control e 404 HTML vs API JSON', async () => {
    const resHealth = await fetch(`${baseUrl}/api/health`);
    assert.equal(resHealth.status, 200);
    const csp = resHealth.headers.get('content-security-policy') || '';
    assert.ok(csp.includes('https://unpkg.com'));
    assert.ok(csp.includes('https://services.arcgisonline.com'));

    const resSw = await fetch(`${baseUrl}/sw.js`);
    assert.equal(resSw.status, 200);
    assert.equal(resSw.headers.get('cache-control'), 'no-cache, no-store, must-revalidate');

    const resApi404 = await fetch(`${baseUrl}/api/endpoint-inesistente`);
    assert.equal(resApi404.status, 404);
    assert.deepEqual(await resApi404.json(), { errore: 'Endpoint non trovato' });

    const resHtml404 = await fetch(`${baseUrl}/pagina-inesistente`);
    assert.equal(resHtml404.status, 404);
    const html = await resHtml404.text();
    assert.ok(html.includes('Strada sbagliata!'));
});

test('GET /api/distributori/vicini: valida coordinate, raggio ed esegue escape LIKE wildcard', async () => {
    const badCoord = await fetch(`${baseUrl}/api/distributori/vicini?lat=41.9abc&lon=12.5`);
    assert.equal(badCoord.status, 400);

    const outOfItaly = await fetch(`${baseUrl}/api/distributori/vicini?lat=10&lon=10`);
    assert.equal(outOfItaly.status, 400);

    const badRadius = await fetch(`${baseUrl}/api/distributori/vicini?lat=41.9&lon=12.5&raggio=0`);
    assert.equal(badRadius.status, 400);

    const okRes = await fetch(`${baseUrl}/api/distributori/vicini?lat=41.9&lon=12.5&raggio=5000&q=100%25_test`);
    assert.equal(okRes.status, 200);
    const selectQ = dbState.queries.find(q => q.sql.includes('ST_DWithin'));
    assert.ok(selectQ);
    assert.ok(selectQ.params.includes('%100\\%\\_test%'));
});

test('GET /api/distributori/:id: valida ID e include ultima_foto nella query e risposta', async () => {
    const badId = await fetch(`${baseUrl}/api/distributori/abc`);
    assert.equal(badId.status, 400);

    const zeroId = await fetch(`${baseUrl}/api/distributori/0`);
    assert.equal(zeroId.status, 400);

    dbState.stationDetailRow = null;
    const notFound = await fetch(`${baseUrl}/api/distributori/999`);
    assert.equal(notFound.status, 404);

    dbState.stationDetailRow = {
        id: 6119,
        nome: 'EnerGas',
        ultima_foto: '/api/segnalazioni/foto/report_1700000000000_abcd1234.webp'
    };
    const found = await fetch(`${baseUrl}/api/distributori/6119`);
    assert.equal(found.status, 200);
    const body = await found.json();
    assert.equal(body.ultima_foto, '/api/segnalazioni/foto/report_1700000000000_abcd1234.webp');
    const detailQuery = dbState.queries.find(q => q.sql.includes('WHERE d.id = $1'));
    assert.ok(detailQuery.sql.includes('AS ultima_foto'));
});

test('POST /api/distributori/percorso: valida input, include NULL stato e pianifica GPL', async () => {
    const badGeo = await fetch(`${baseUrl}/api/distributori/percorso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geojson: { type: 'Point', coordinates: [12, 41] } })
    });
    assert.equal(badGeo.status, 400);

    const validLine = {
        type: 'LineString',
        coordinates: [[12.49, 41.90], [11.25, 43.77]]
    };

    const badAutonomy = await fetch(`${baseUrl}/api/distributori/percorso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geojson: validLine, carburante: 'gpl', autonomia_km: 20 })
    });
    assert.equal(badAutonomy.status, 400);

    const resTutte = await fetch(`${baseUrl}/api/distributori/percorso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geojson: validLine, carburante: 'tutte', autonomia_km: 200 })
    });
    assert.equal(resTutte.status, 200);
    const dataTutte = await resTutte.json();
    assert.equal(dataTutte.planner, null);

    const resGpl = await fetch(`${baseUrl}/api/distributori/percorso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geojson: validLine, carburante: 'gpl', autonomia_km: 200 })
    });
    assert.equal(resGpl.status, 200);
    const dataGpl = await resGpl.json();
    assert.ok(dataGpl.planner);
    assert.equal(dataGpl.planner.recommendations[0].fuel, 'gpl');
    const routeQuery = dbState.queries.find(q => q.sql.includes('route_metrics'));
    assert.ok(routeQuery.sql.includes("(s.stato IS NULL OR s.stato <> 'chiuso')"));
});

test('POST /api/segnalazioni: valida tipi, sanitizza dettagli, non sovrascrive stato su sola coda e gestisce fallback INSERT', async () => {
    const badType = await fetch(`${baseUrl}/api/segnalazioni`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.1' },
        body: JSON.stringify({ distributore_id: 1, tipo_segnalazione: 'hack_type' })
    });
    assert.equal(badType.status, 400);

    dbState.stationExists = false;
    const missingStation = await fetch(`${baseUrl}/api/segnalazioni`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.2' },
        body: JSON.stringify({ distributore_id: 999999, tipo_segnalazione: 'coda' })
    });
    assert.equal(missingStation.status, 404);

    // Sola coda su stazione chiusa con payload sporco (livello invalido & foto_url finto dal client)
    dbState.stationExists = true;
    dbState.consensusRow = {
        voti_aperto: '0',
        voti_chiuso: '0',
        voti_no_benzina: '0',
        voti_no_diesel: '0',
        media_coda: '2',
        totale_segnalazioni_recenti: '1'
    };
    const queueOnlyRes = await fetch(`${baseUrl}/api/segnalazioni`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.3' },
        body: JSON.stringify({
            distributore_id: 6119,
            tipo_segnalazione: 'coda',
            dettagli: { livello: 'abc', foto_url: '/evil.png' }
        })
    });
    assert.equal(queueOnlyRes.status, 201);
    const queueData = await queueOnlyRes.json();
    assert.equal(queueData.consenso.stato, 'invariato');
    assert.equal(queueData.foto_url, null);

    const insertReport = dbState.queries.find(q => q.sql.includes('INSERT INTO segnalazioni_utenti'));
    const savedDetails = JSON.parse(insertReport.params[2]);
    assert.equal(savedDetails.livello, undefined);
    assert.equal(savedDetails.foto_url, undefined);

    const updateStato = dbState.queries.find(q => q.sql.trim().startsWith('UPDATE stato_operativo'));
    assert.ok(updateStato, 'Query UPDATE stato_operativo non trovata');
    assert.equal(updateStato.sql.includes('stato ='), false);

    // Verifica fallback INSERT quando UPDATE stato_operativo ha rowCount === 0
    dbState.queries = [];
    dbState.statoUpdateRowCount = 0;
    const fallbackRes = await fetch(`${baseUrl}/api/segnalazioni`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.4' },
        body: JSON.stringify({
            distributore_id: 6119,
            tipo_segnalazione: 'foto'
        })
    });
    assert.equal(fallbackRes.status, 201);
    assert.ok(dbState.queries.some(q => q.sql.includes('INSERT INTO stato_operativo')));
});

test('GET /api/segnalazioni/foto/:filename: rifiuta nomi file non conformi', async () => {
    const resInvalid = await fetch(`${baseUrl}/api/segnalazioni/foto/non_valido%25.webp`);
    assert.equal(resInvalid.status, 400);
});

test('POST /api/segnalazioni/feedback: valida input, email e applica rate limiter per IP con trust proxy', async () => {
    const shortMsg = await fetch(`${baseUrl}/api/segnalazioni/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.50' },
        body: JSON.stringify({ messaggio: 'hi' })
    });
    assert.equal(shortMsg.status, 400);

    const badEmail = await fetch(`${baseUrl}/api/segnalazioni/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.50' },
        body: JSON.stringify({ messaggio: 'Ottima app davvero utile', email: 'non-valida' })
    });
    assert.equal(badEmail.status, 400);

    // 10 richieste con stesso IP passano (2 consumate sopra? No, rateLimiter conta anche 400! Usiamo IP dedicato 10.0.0.99)
    for (let i = 0; i < 10; i++) {
        const okFb = await fetch(`${baseUrl}/api/segnalazioni/feedback`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.99' },
            body: JSON.stringify({ messaggio: `Feedback test #${i}`, email: 'utente@esempio.it' })
        });
        assert.equal(okFb.status, 201);
    }

    // 11esima richiesta dallo stesso IP -> 429
    const blocked = await fetch(`${baseUrl}/api/segnalazioni/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.99' },
        body: JSON.stringify({ messaggio: 'Undicesima richiesta dello stesso IP' })
    });
    assert.equal(blocked.status, 429);

    // Richiesta da un IP diverso -> non bloccata (verifica trust proxy attivo)
    const otherIp = await fetch(`${baseUrl}/api/segnalazioni/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.100' },
        body: JSON.stringify({ messaggio: 'Richiesta da un altro utente' })
    });
    assert.equal(otherIp.status, 201);
});
