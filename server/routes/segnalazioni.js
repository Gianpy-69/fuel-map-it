// ============================================================
// Rotte segnalazioni – Motore di Consenso + Posizione Errata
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

// Cartella upload locale per caching rapido
const uploadDir = path.join(__dirname, '..', '..', 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// Configurazione Upload Foto in memoria per elaborazione e compressione WebP
const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // Max 5 MB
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

const VALID_REPORT_TYPES = new Set([
    'stato',
    'riaperto',
    'carburante_esaurito',
    'coda',
    'foto',
    'posizione_errata'
]);
const PHOTO_FILENAME_REGEX = /^report_\d{10,16}_[a-f0-9]{8}\.webp$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// GET /api/segnalazioni/foto/:filename - Recupero persistente foto (Cache locale o Supabase DB)
router.get('/foto/:filename', async (req, res) => {
    try {
        const filename = path.basename(String(req.params.filename || ''));
        if (!PHOTO_FILENAME_REGEX.test(filename)) {
            return res.status(400).send('Nome file non valido');
        }
        const filePath = path.join(uploadDir, filename);

        // 1. Se il file è presente nella cache locale del server
        if (fs.existsSync(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
            return res.sendFile(filePath);
        }

        // 2. Se il disco di Render si è azzerato al riavvio, recupera il backup da PostgreSQL
        const result = await pool.query(`
            SELECT dettagli->>'foto_base64' AS foto_base64
            FROM segnalazioni_utenti
            WHERE dettagli->>'foto_filename' = $1
            LIMIT 1
        `, [filename]);

        if (result.rows.length > 0 && result.rows[0].foto_base64) {
            const imgBuffer = Buffer.from(result.rows[0].foto_base64, 'base64');
            try {
                fs.writeFileSync(filePath, imgBuffer);
            } catch (_) {}

            res.setHeader('Content-Type', 'image/webp');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            return res.send(imgBuffer);
        }

        return res.status(404).send('Foto non trovata');
    } catch (err) {
        console.error('Errore recupero foto segnalazione:', err.message);
        return res.status(500).send('Errore caricamento immagine');
    }
});

// POST /api/segnalazioni
router.post('/', rateLimiter, upload.single('foto'), async (req, res) => {
    let client = null;
    let transactionStarted = false;
    try {
        let { 
            distributore_id, 
            tipo_segnalazione, 
            dettagli,
            lat_utente,
            lon_utente
        } = req.body;

        if (typeof dettagli === 'string') {
            try { dettagli = JSON.parse(dettagli); } catch (e) { dettagli = {}; }
        }
        if (!dettagli || typeof dettagli !== 'object' || Array.isArray(dettagli)) {
            dettagli = {};
        }
        // Il client non può impostare direttamente i campi foto (riservati al server)
        delete dettagli.foto_base64;
        delete dettagli.foto_filename;
        delete dettagli.foto_url;

        // Validazione campi strutturati nei dettagli
        if (dettagli.stato !== undefined && dettagli.stato !== 'aperto' && dettagli.stato !== 'chiuso') {
            delete dettagli.stato;
        }
        if (dettagli.carburante !== undefined && dettagli.carburante !== 'benzina' && dettagli.carburante !== 'diesel') {
            delete dettagli.carburante;
        }
        if (dettagli.livello !== undefined && dettagli.livello !== null) {
            const parsedLivello = Number(dettagli.livello);
            if (Number.isInteger(parsedLivello) && parsedLivello >= 0 && parsedLivello <= 3) {
                dettagli.livello = parsedLivello;
            } else {
                delete dettagli.livello;
            }
        }

        distributore_id = Number.parseInt(distributore_id, 10);
        if (!Number.isInteger(distributore_id) || distributore_id <= 0 || !tipo_segnalazione) {
            return res.status(400).json({ errore: 'distributore_id e tipo_segnalazione obbligatori' });
        }
        if (!VALID_REPORT_TYPES.has(tipo_segnalazione)) {
            return res.status(400).json({ errore: 'tipo_segnalazione non valido' });
        }

        client = await pool.connect();

        const distCheck = await client.query('SELECT id FROM distributori WHERE id = $1', [distributore_id]);
        if (distCheck.rows.length === 0) {
            return res.status(404).json({ errore: 'Distributore non trovato' });
        }

        if (req.file) {
            try {
                // Comprimi e ottimizza immagine in WebP (max 1000px, 30-50 KB)
                const compressedBuffer = await sharp(req.file.buffer)
                    .resize(1000, 1000, { fit: 'inside', withoutEnlargement: true })
                    .webp({ quality: 78 })
                    .toBuffer();

                const filename = `report_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.webp`;
                const filePath = path.join(uploadDir, filename);

                // Scrivi su disco per accesso immediato
                fs.writeFileSync(filePath, compressedBuffer);

                // Salva backup persistente in base64 nel database per non perderla ai riavvii
                dettagli.foto_filename = filename;
                dettagli.foto_base64 = compressedBuffer.toString('base64');
                dettagli.foto_url = `/api/segnalazioni/foto/${filename}`;
            } catch (imgErr) {
                console.warn('Errore compressione foto:', imgErr.message);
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

        // 1. Inserimento segnalazione con parametri protetti
        const insertParams = [
            distributore_id,
            tipo_segnalazione,
            JSON.stringify(dettagli),
            sessionId,
            ipHash
        ];

        let insertSql = `
            INSERT INTO segnalazioni_utenti 
                (distributore_id, tipo_segnalazione, dettagli, session_id, ip_hash, posizione_utente)
            VALUES ($1, $2, $3, $4, $5, NULL)
        `;

        if (hasValidCoords) {
            insertParams.push(numLon, numLat);
            insertSql = `
                INSERT INTO segnalazioni_utenti 
                    (distributore_id, tipo_segnalazione, dettagli, session_id, ip_hash, posizione_utente)
                VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography)
            `;
        }

        await client.query(insertSql, insertParams);

        // 2. SE È UNA SEGNALAZIONE DI POSIZIONE ERRATA
        if (tipo_segnalazione === 'posizione_errata') {
            await client.query(`
                UPDATE distributori
                SET 
                    segnalazioni_errore = segnalazioni_errore + 1,
                    nascosto = CASE WHEN segnalazioni_errore + 1 >= 3 THEN true ELSE nascosto END
                WHERE id = $1
            `, [distributore_id]);

            await client.query('COMMIT');
            return res.status(201).json({
                messaggio: 'Segnalazione di posizione errata registrata. Grazie per il supporto!'
            });
        }

        // 3. ALGORITMO DI CONSENSO NORMALE (Stato / Carburante / Coda)
        const consensusResult = await client.query(`
            SELECT 
                COUNT(*) FILTER (
                    WHERE tipo_segnalazione = 'riaperto'
                       OR (tipo_segnalazione = 'stato' AND dettagli->>'stato' = 'aperto')
                ) AS voti_aperto,
                COUNT(*) FILTER (
                    WHERE tipo_segnalazione = 'stato' AND dettagli->>'stato' = 'chiuso'
                ) AS voti_chiuso,
                COUNT(*) FILTER (
                    WHERE (tipo_segnalazione = 'carburante_esaurito' AND dettagli->>'carburante' = 'benzina')
                       OR dettagli->>'benzina_esaurita' = 'true'
                ) AS voti_no_benzina,
                COUNT(*) FILTER (
                    WHERE (tipo_segnalazione = 'carburante_esaurito' AND dettagli->>'carburante' = 'diesel')
                       OR dettagli->>'diesel_esaurito' = 'true'
                ) AS voti_no_diesel,
                ROUND(
                    AVG((dettagli->>'livello')::numeric)
                    FILTER (WHERE (dettagli->>'livello') ~ '^[0-3]$')
                ) AS media_coda,
                COUNT(*) AS totale_segnalazioni_recenti
            FROM segnalazioni_utenti
            WHERE distributore_id = $1 
              AND created_at >= NOW() - INTERVAL '90 minutes'
        `, [distributore_id]);

        const c = consensusResult.rows[0] || {};
        const votiAperto = Number.parseInt(c.voti_aperto, 10) || 0;
        const votiChiuso = Number.parseInt(c.voti_chiuso, 10) || 0;
        const votiNoBenzina = Number.parseInt(c.voti_no_benzina, 10) || 0;
        const votiNoDiesel = Number.parseInt(c.voti_no_diesel, 10) || 0;
        const mediaCoda = c.media_coda !== null && c.media_coda !== undefined
            ? Number.parseInt(c.media_coda, 10)
            : null;

        // Aggiorna stato solo se esistono effettivamente voti aperto/chiuso (non forzare 'aperto' su sola coda o foto)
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
        const updateParams = [distributore_id];

        if (nuovoStato !== null) {
            updateParams.push(nuovoStato);
            setClauses.push(`stato = $${updateParams.length}`);
        }

        if (votiNoBenzina >= 2) {
            setClauses.push('benzina_disponibile = false');
        } else if (nuovoStato === 'aperto') {
            setClauses.push('benzina_disponibile = CASE WHEN prezzo_benzina IS NOT NULL THEN true ELSE benzina_disponibile END');
        }

        if (votiNoDiesel >= 2) {
            setClauses.push('diesel_disponibile = false');
        } else if (nuovoStato === 'aperto') {
            setClauses.push('diesel_disponibile = CASE WHEN prezzo_diesel IS NOT NULL THEN true ELSE diesel_disponibile END');
        }

        if (mediaCoda !== null && Number.isFinite(mediaCoda)) {
            updateParams.push(mediaCoda);
            setClauses.push(`livello_coda = $${updateParams.length}`);
        }

        const updateSql = `
            UPDATE stato_operativo
            SET ${setClauses.join(', ')}
            WHERE distributore_id = $1
        `;
        const updateRes = await client.query(updateSql, updateParams);

        if (updateRes.rowCount === 0) {
            await client.query(`
                INSERT INTO stato_operativo
                    (distributore_id, stato, benzina_disponibile, diesel_disponibile, livello_coda, conferme, ultimo_aggiornamento)
                VALUES ($1, $2, $3, $4, $5, 1, NOW())
            `, [
                distributore_id,
                nuovoStato || 'aperto',
                votiNoBenzina >= 2 ? false : null,
                votiNoDiesel >= 2 ? false : null,
                mediaCoda ?? 0
            ]);
        }

        await client.query('COMMIT');

        res.status(201).json({
            messaggio: 'Segnalazione registrata con successo',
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
        console.error('Errore elaborazione segnalazione:', err.message);
        res.status(500).json({ errore: 'Errore interno del server' });
    } finally {
        if (client) client.release();
    }
});

async function notifyTelegramFeedback({ messaggio, email, version, sessionId }) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId || typeof fetch !== 'function') return;

    const lines = [
        '💬 Nuovo Feedback Fuel Map Italia',
        `Messaggio: ${messaggio}`,
        email ? `Email: ${email}` : 'Email: non indicata',
        `Versione: ${version} | Sessione: ${sessionId}`
    ];

    try {
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                text: lines.join('\n')
            })
        });
    } catch (err) {
        console.warn('Notifica Telegram feedback non inviata:', err.message);
    }
}

// POST /api/segnalazioni/feedback - Ricezione feedback e suggerimenti utenti
router.post('/feedback', rateLimiter, async (req, res) => {
    try {
        const { messaggio, email, app_version } = req.body;
        if (!messaggio || typeof messaggio !== 'string' || messaggio.trim().length < 3) {
            return res.status(400).json({ errore: 'Il messaggio deve contenere almeno 3 caratteri' });
        }

        const sessionId = String(req.headers['x-session-id'] || req.body.session_id || 'anonymous').substring(0, 64);
        const cleanMsg = messaggio.trim().substring(0, 3000);
        const rawEmail = email && typeof email === 'string' ? email.trim().substring(0, 200) : '';
        if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
            return res.status(400).json({ errore: 'Indirizzo email non valido' });
        }
        const cleanEmail = rawEmail || null;
        const version = app_version && typeof app_version === 'string' ? app_version.trim().substring(0, 20) : '1.0.0';

        await pool.query(`
            INSERT INTO feedback_utenti (messaggio, email, app_version, session_id)
            VALUES ($1, $2, $3, $4)
        `, [cleanMsg, cleanEmail, version, sessionId]);

        // Invio opzionale istantaneo su Telegram se configurato in .env
        notifyTelegramFeedback({
            messaggio: cleanMsg,
            email: cleanEmail,
            version,
            sessionId
        });

        return res.status(201).json({ status: 'ok', messaggio: 'Feedback ricevuto con successo! Grazie per il supporto.' });
    } catch (err) {
        console.error('Errore invio feedback:', err.message);
        return res.status(500).json({ errore: 'Impossibile inviare il feedback' });
    }
});

module.exports = router;