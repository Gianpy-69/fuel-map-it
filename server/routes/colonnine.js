'use strict';

// ============================================================
// Rotte Colonnine Ricarica EV — Ricerca, Percorso & Segnalazioni
// ============================================================
const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const sharp = require('sharp');
const pool = require('../db');
const rateLimiter = require('../middleware/rateLimiter');

const uploadDir = path.join(__dirname, '..', '..', 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const allowed = /jpeg|jpg|png|webp/;
        const mime = allowed.test(file.mimetype);
        const ext = allowed.test(path.extname(file.originalname).toLowerCase());
        if (mime && ext) return cb(null, true);
        const err = new Error('Formato immagine non supportato. Usa JPG, PNG o WebP.');
        err.isUploadValidation = true;
        cb(err);
    }
});

const VALID_ROUTE_PREFERENCES = new Set([
    'tutte',
    'solo_autostrada',
    'risparmio'
]);

const VALID_EV_REPORT_TYPES = new Set([
    'stato',
    'coda',
    'foto',
    'posizione_errata'
]);

const EV_PHOTO_FILENAME_REGEX = /^ev_report_\d{10,16}_[a-f0-9]{8}\.webp$/;

function parseFiniteNumber(value) {
    if (value === null || value === undefined || typeof value === 'object') {
        return null;
    }
    const trimmed = String(value).trim();
    if (trimmed.length === 0) return null;
    const number = Number(trimmed);
    return Number.isFinite(number) ? number : null;
}

function isItalianCoordinate(lat, lon) {
    return (
        lat !== null &&
        lon !== null &&
        lat >= 35.5 &&
        lat <= 47.1 &&
        lon >= 6.6 &&
        lon <= 18.5
    );
}

// GET /api/colonnine/vicine
router.get('/vicine', async (req, res) => {
    try {
        const lat = parseFiniteNumber(req.query.lat);
        const lon = parseFiniteNumber(req.query.lon);
        const parsedRadius = Number.parseInt(String(req.query.raggio ?? ''), 10);
        const radius = Number.isFinite(parsedRadius) ? parsedRadius : 10000;
        const onlyOpen = req.query.solo_aperti === 'true';
        const minKw = parseFiniteNumber(req.query.min_kw);
        const textQuery = typeof req.query.q === 'string' ? req.query.q.trim() : null;

        if (!isItalianCoordinate(lat, lon)) {
            return res.status(400).json({
                errore: 'Coordinate non valide o fuori dal territorio italiano'
            });
        }

        if (radius <= 0) {
            return res.status(400).json({
                errore: 'Il raggio deve essere maggiore di zero'
            });
        }

        const effectiveRadius = Math.min(radius, 50000);
        const whereClauses = [
            'c.nascosto = false',
            `ST_DWithin(c.posizione, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $3)`
        ];
        const params = [lat, lon, effectiveRadius];

        if (onlyOpen) {
            whereClauses.push("(c.stato IS NULL OR c.stato <> 'chiuso')");
        }

        if (minKw !== null && minKw > 0) {
            params.push(minKw);
            whereClauses.push(`c.potenza_max_kw >= $${params.length}`);
        }

        if (textQuery !== null && textQuery.length > 0) {
            const escapedQuery = textQuery
                .substring(0, 100)
                .replace(/[\\%_]/g, (char) => `\\${char}`);
            params.push(`%${escapedQuery}%`);
            const searchParam = `$${params.length}`;
            whereClauses.push(`(
                c.nome ILIKE ${searchParam}
                OR c.operatore ILIKE ${searchParam}
                OR c.indirizzo ILIKE ${searchParam}
                OR c.comune ILIKE ${searchParam}
            )`);
        }

        const querySql = `
            SELECT
                c.id,
                c.id_pun,
                'ev' AS tipo,
                c.nome,
                c.operatore,
                c.indirizzo,
                c.comune,
                c.provincia,
                c.potenza_max_kw,
                c.fascia_potenza,
                c.punti_ricarica,
                c.connettori,
                c.orario_apertura,
                c.autostradale,
                c.stato,
                c.livello_coda,
                c.conferme,
                c.ultimo_aggiornamento,
                ST_Y(c.posizione::geometry) AS lat,
                ST_X(c.posizione::geometry) AS lon,
                ST_Distance(
                    c.posizione,
                    ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography
                ) AS distanza_m,
                (
                    SELECT sc.dettagli->>'foto_url'
                    FROM segnalazioni_colonnine sc
                    WHERE sc.colonnina_id = c.id
                      AND sc.dettagli->>'foto_url' IS NOT NULL
                    ORDER BY sc.created_at DESC
                    LIMIT 1
                ) AS ultima_foto
            FROM colonnine_ev c
            WHERE ${whereClauses.join(' AND ')}
            ORDER BY distanza_m ASC
            LIMIT 150
        `;

        const result = await pool.query(querySql, params);
        return res.json({
            totale: result.rows.length,
            raggio_m: effectiveRadius,
            colonnine: result.rows
        });
    } catch (error) {
        console.error('Errore query colonnine vicine:', error.message);
        return res.status(500).json({ errore: 'Errore interno del server' });
    }
});

// GET /api/colonnine/foto/:filename (dichiarata prima di /:id)
router.get('/foto/:filename', async (req, res) => {
    try {
        const filename = path.basename(String(req.params.filename || ''));
        if (!EV_PHOTO_FILENAME_REGEX.test(filename)) {
            return res.status(400).send('Nome file non valido');
        }
        const filePath = path.join(uploadDir, filename);

        if (fs.existsSync(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
            return res.sendFile(filePath);
        }

        const result = await pool.query(`
            SELECT dettagli->>'foto_base64' AS foto_base64
            FROM segnalazioni_colonnine
            WHERE dettagli->>'foto_filename' = $1
            LIMIT 1
        `, [filename]);

        if (result.rows.length > 0 && result.rows[0].foto_base64) {
            const imgBuffer = Buffer.from(result.rows[0].foto_base64, 'base64');
            try { fs.writeFileSync(filePath, imgBuffer); } catch (_) {}
            res.setHeader('Content-Type', 'image/webp');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            return res.send(imgBuffer);
        }

        return res.status(404).send('Foto non trovata');
    } catch (err) {
        console.error('Errore recupero foto colonnina:', err.message);
        return res.status(500).send('Errore caricamento immagine');
    }
});

// GET /api/colonnine/:id
router.get('/:id', async (req, res) => {
    try {
        const id = Number.parseInt(req.params.id, 10);
        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ errore: 'ID non valido' });
        }

        const result = await pool.query(`
            SELECT
                c.id,
                c.id_pun,
                'ev' AS tipo,
                c.nome,
                c.operatore,
                c.indirizzo,
                c.comune,
                c.provincia,
                c.potenza_max_kw,
                c.fascia_potenza,
                c.punti_ricarica,
                c.connettori,
                c.orario_apertura,
                c.autostradale,
                c.stato,
                c.livello_coda,
                c.conferme,
                c.ultimo_aggiornamento,
                ST_Y(c.posizione::geometry) AS lat,
                ST_X(c.posizione::geometry) AS lon,
                (
                    SELECT sc.dettagli->>'foto_url'
                    FROM segnalazioni_colonnine sc
                    WHERE sc.colonnina_id = c.id
                      AND sc.dettagli->>'foto_url' IS NOT NULL
                    ORDER BY sc.created_at DESC
                    LIMIT 1
                ) AS ultima_foto
            FROM colonnine_ev c
            WHERE c.id = $1
              AND c.nascosto = false
        `, [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ errore: 'Colonnina non trovata' });
        }

        return res.json(result.rows[0]);
    } catch (error) {
        console.error('Errore dettaglio colonnina:', error.message);
        return res.status(500).json({ errore: 'Errore interno del server' });
    }
});

// POST /api/colonnine/percorso
router.post('/percorso', async (req, res) => {
    try {
        const {
            geojson,
            autonomia_km: requestedAutonomyKm,
            buffer_m: requestedBuffer,
            preferenza: requestedPreference,
            includi_chiusi: requestedIncludeClosed,
            min_kw: requestedMinKw
        } = req.body;

        if (
            !geojson ||
            geojson.type !== 'LineString' ||
            !Array.isArray(geojson.coordinates) ||
            geojson.coordinates.length < 2
        ) {
            return res.status(400).json({
                errore: 'Tracciato GeoJSON LineString non valido'
            });
        }

        const coordinatesAreValid = geojson.coordinates.every(
            (coord) =>
                Array.isArray(coord) &&
                coord.length >= 2 &&
                Number.isFinite(Number(coord[0])) &&
                Number.isFinite(Number(coord[1])) &&
                Number(coord[0]) >= -180 &&
                Number(coord[0]) <= 180 &&
                Number(coord[1]) >= -90 &&
                Number(coord[1]) <= 90
        );

        if (!coordinatesAreValid) {
            return res.status(400).json({
                errore: 'Coordinate del tracciato non valide'
            });
        }

        const parsedBuffer = Number.parseInt(String(requestedBuffer ?? ''), 10);
        const effectiveBuffer = Math.min(
            Math.max(Number.isFinite(parsedBuffer) ? parsedBuffer : 2500, 500),
            4000
        );

        const preference = typeof requestedPreference === 'string'
            ? requestedPreference.trim().toLowerCase()
            : 'tutte';

        if (!VALID_ROUTE_PREFERENCES.has(preference)) {
            return res.status(400).json({ errore: 'Preferenza percorso non valida' });
        }

        const autonomyKm = Number.parseFloat(String(requestedAutonomyKm ?? 250));
        if (!Number.isFinite(autonomyKm) || autonomyKm < 50 || autonomyKm > 1500) {
            return res.status(400).json({
                errore: 'autonomia_km deve essere compresa tra 50 e 1500 km'
            });
        }

        const includeClosed = requestedIncludeClosed === true;
        const statusClause = includeClosed ? '' : "AND (c.stato IS NULL OR c.stato <> 'chiuso')";

        let preferenceClause = '';
        if (preference === 'solo_autostrada') {
            preferenceClause = 'AND c.autostradale = true';
        } else if (preference === 'risparmio') {
            preferenceClause = 'AND c.autostradale = false';
        }

        const minKw = parseFiniteNumber(requestedMinKw);
        const params = [JSON.stringify(geojson), effectiveBuffer];
        let minKwClause = '';
        if (minKw !== null && minKw > 0) {
            params.push(minKw);
            minKwClause = `AND c.potenza_max_kw >= $${params.length}`;
        }

        const querySql = `
            WITH route AS (
                SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS geom
            ),
            route_metrics AS (
                SELECT geom, ST_Length(geom::geography) AS length_m
                FROM route
            ),
            ev_candidates AS (
                SELECT
                    c.id,
                    c.id_pun,
                    'ev' AS tipo,
                    c.nome,
                    c.operatore,
                    c.indirizzo,
                    c.comune,
                    c.provincia,
                    c.potenza_max_kw,
                    c.fascia_potenza,
                    c.punti_ricarica,
                    c.connettori,
                    c.orario_apertura,
                    c.autostradale,
                    c.stato,
                    c.livello_coda,
                    c.conferme,
                    c.ultimo_aggiornamento,
                    ST_Y(c.posizione::geometry) AS lat,
                    ST_X(c.posizione::geometry) AS lon,
                    ROUND(ST_Distance(c.posizione, route_metrics.geom::geography)::numeric) AS dist_tracciato_m,
                    ROUND((route_position.route_fraction * route_metrics.length_m)::numeric) AS progress_m,
                    FLOOR(route_position.route_fraction * route_metrics.length_m / 30000)::int AS route_segment
                FROM colonnine_ev c
                CROSS JOIN route_metrics
                CROSS JOIN LATERAL (
                    SELECT ST_LineLocatePoint(route_metrics.geom, c.posizione::geometry) AS route_fraction
                ) route_position
                WHERE c.nascosto = false
                  ${statusClause}
                  AND ST_DWithin(c.posizione, route_metrics.geom::geography, $2)
                  ${preferenceClause}
                  ${minKwClause}
            ),
            ranked_ev AS (
                SELECT
                    ev_candidates.*,
                    ROW_NUMBER() OVER (
                        PARTITION BY route_segment
                        ORDER BY potenza_max_kw DESC, autostradale DESC, progress_m ASC
                    ) AS segment_rank
                FROM ev_candidates
            )
            SELECT
                id, id_pun, tipo, nome, operatore, indirizzo, comune, provincia,
                potenza_max_kw, fascia_potenza, punti_ricarica, connettori,
                orario_apertura, autostradale, stato, livello_coda, conferme,
                ultimo_aggiornamento, lat, lon, dist_tracciato_m, progress_m
            FROM ranked_ev
            WHERE segment_rank <= (
                SELECT CASE WHEN length_m <= 300000 THEN 60 ELSE 5 END
                FROM route_metrics
            )
            ORDER BY progress_m ASC, potenza_max_kw DESC
        `;

        const result = await pool.query(querySql, params);
        return res.json({
            totale: result.rows.length,
            buffer_m: effectiveBuffer,
            autonomia_km: autonomyKm,
            colonnine: result.rows
        });
    } catch (error) {
        console.error('Errore ricerca colonnine su percorso:', error.message);
        return res.status(500).json({ errore: 'Errore durante la ricerca colonnine sul percorso' });
    }
});

// POST /api/colonnine/segnalazioni
router.post('/segnalazioni', rateLimiter, upload.single('foto'), async (req, res) => {
    let client = null;
    let transactionStarted = false;
    try {
        let {
            colonnina_id,
            tipo_segnalazione,
            dettagli,
            lat_utente,
            lon_utente
        } = req.body;

        if (typeof dettagli === 'string') {
            try { dettagli = JSON.parse(dettagli); } catch (_) { dettagli = {}; }
        }
        if (!dettagli || typeof dettagli !== 'object' || Array.isArray(dettagli)) {
            dettagli = {};
        }

        delete dettagli.foto_base64;
        delete dettagli.foto_filename;
        delete dettagli.foto_url;

        if (dettagli.stato !== undefined && dettagli.stato !== 'aperto' && dettagli.stato !== 'chiuso') {
            delete dettagli.stato;
        }
        if (dettagli.livello !== undefined && dettagli.livello !== null) {
            const parsedLivello = Number(dettagli.livello);
            if (Number.isInteger(parsedLivello) && parsedLivello >= 0 && parsedLivello <= 3) {
                dettagli.livello = parsedLivello;
            } else {
                delete dettagli.livello;
            }
        }

        colonnina_id = Number.parseInt(colonnina_id, 10);
        if (!Number.isInteger(colonnina_id) || colonnina_id <= 0 || !tipo_segnalazione) {
            return res.status(400).json({ errore: 'colonnina_id e tipo_segnalazione obbligatori' });
        }
        if (!VALID_EV_REPORT_TYPES.has(tipo_segnalazione)) {
            return res.status(400).json({ errore: 'tipo_segnalazione non valido' });
        }

        client = await pool.connect();

        const checkRes = await client.query('SELECT id FROM colonnine_ev WHERE id = $1', [colonnina_id]);
        if (checkRes.rows.length === 0) {
            return res.status(404).json({ errore: 'Colonnina non trovata' });
        }

        if (req.file) {
            try {
                const compressedBuffer = await sharp(req.file.buffer)
                    .resize(1000, 1000, { fit: 'inside', withoutEnlargement: true })
                    .webp({ quality: 78 })
                    .toBuffer();

                const filename = `ev_report_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.webp`;
                const filePath = path.join(uploadDir, filename);
                fs.writeFileSync(filePath, compressedBuffer);

                dettagli.foto_filename = filename;
                dettagli.foto_base64 = compressedBuffer.toString('base64');
                dettagli.foto_url = `/api/colonnine/foto/${filename}`;
            } catch (imgErr) {
                console.warn('Errore compressione foto colonnina:', imgErr.message);
            }
        }

        const sessionId = String(req.headers['x-session-id'] || req.body.session_id || crypto.randomUUID()).substring(0, 64);
        const ipRaw = req.ip || req.socket?.remoteAddress || '0.0.0.0';
        const ipHash = crypto.createHash('sha256').update(ipRaw).digest('hex').substring(0, 16);

        await client.query('BEGIN');
        transactionStarted = true;

        const numLat = parseFloat(lat_utente);
        const numLon = parseFloat(lon_utente);
        const hasValidCoords = Number.isFinite(numLat) && Number.isFinite(numLon) &&
                               numLat >= 35.5 && numLat <= 47.1 && numLon >= 6.6 && numLon <= 18.5;

        const insertParams = [
            colonnina_id,
            tipo_segnalazione,
            JSON.stringify(dettagli),
            sessionId,
            ipHash
        ];

        let insertSql = `
            INSERT INTO segnalazioni_colonnine
                (colonnina_id, tipo_segnalazione, dettagli, session_id, ip_hash, posizione_utente)
            VALUES ($1, $2, $3, $4, $5, NULL)
        `;
        if (hasValidCoords) {
            insertParams.push(numLon, numLat);
            insertSql = `
                INSERT INTO segnalazioni_colonnine
                    (colonnina_id, tipo_segnalazione, dettagli, session_id, ip_hash, posizione_utente)
                VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography)
            `;
        }
        await client.query(insertSql, insertParams);

        if (tipo_segnalazione === 'posizione_errata') {
            await client.query(`
                UPDATE colonnine_ev
                SET
                    segnalazioni_errore = segnalazioni_errore + 1,
                    nascosto = CASE WHEN segnalazioni_errore + 1 >= 3 THEN true ELSE nascosto END
                WHERE id = $1
            `, [colonnina_id]);

            await client.query('COMMIT');
            return res.status(201).json({
                messaggio: 'Segnalazione di posizione errata registrata. Grazie per il supporto!'
            });
        }

        const consensusRes = await client.query(`
            SELECT
                COUNT(*) FILTER (WHERE tipo_segnalazione = 'stato' AND dettagli->>'stato' = 'aperto') AS voti_aperto,
                COUNT(*) FILTER (WHERE tipo_segnalazione = 'stato' AND dettagli->>'stato' = 'chiuso') AS voti_chiuso,
                ROUND(
                    AVG((dettagli->>'livello')::numeric)
                    FILTER (WHERE (dettagli->>'livello') ~ '^[0-3]$')
                ) AS media_coda
            FROM segnalazioni_colonnine
            WHERE colonnina_id = $1
              AND created_at >= NOW() - INTERVAL '90 minutes'
        `, [colonnina_id]);

        const c = consensusRes.rows[0] || {};
        const votiAperto = Number.parseInt(c.voti_aperto, 10) || 0;
        const votiChiuso = Number.parseInt(c.voti_chiuso, 10) || 0;
        const mediaCoda = c.media_coda !== null && c.media_coda !== undefined
            ? Number.parseInt(c.media_coda, 10)
            : null;

        let nuovoStato = null;
        if (votiChiuso > votiAperto) {
            nuovoStato = 'chiuso';
        } else if (votiChiuso > 0 && votiChiuso === votiAperto) {
            nuovoStato = 'parziale';
        } else if (votiAperto > votiChiuso) {
            nuovoStato = 'aperto';
        }

        const setClauses = [
            'conferme = COALESCE(conferme, 0) + 1',
            'ultimo_aggiornamento = NOW()'
        ];
        const updateParams = [colonnina_id];

        if (nuovoStato !== null) {
            updateParams.push(nuovoStato);
            setClauses.push(`stato = $${updateParams.length}`);
        }
        if (mediaCoda !== null && Number.isFinite(mediaCoda)) {
            updateParams.push(mediaCoda);
            setClauses.push(`livello_coda = $${updateParams.length}`);
        }

        await client.query(`
            UPDATE colonnine_ev
            SET ${setClauses.join(', ')}
            WHERE id = $1
        `, updateParams);

        await client.query('COMMIT');
        return res.status(201).json({
            messaggio: 'Segnalazione colonnina registrata con successo',
            consenso: {
                stato: nuovoStato || 'invariato',
                voti_aperto: votiAperto,
                voti_chiuso: votiChiuso,
                livello_coda: mediaCoda
            },
            foto_url: dettagli.foto_url || null
        });
    } catch (err) {
        if (transactionStarted && client) {
            try { await client.query('ROLLBACK'); } catch (_) {}
        }
        console.error('Errore elaborazione segnalazione colonnina:', err.message);
        return res.status(500).json({ errore: 'Errore interno del server' });
    } finally {
        if (client) client.release();
    }
});

module.exports = router;
