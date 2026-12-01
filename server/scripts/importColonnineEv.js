'use strict';

// ============================================================
// Importer Colonnine Ricarica EV — Dataset Nazionale PUN (MASE/GSE via onData)
// ============================================================
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const DEFAULT_CSV_URL =
    'https://raw.githubusercontent.com/ondata/rete_ricarica_veicoli_elettrici/main/data/pdr_latest_ready.csv';

const OPERATOR_PREFIXES = [
    ['REVE', 'Repower'],
    ['EMOE', 'E-Moving'],
    ['ENX', 'Enel X Way'],
    ['BEC', 'Plenitude (Be Charge)'],
    ['EWI', 'Ewiva'],
    ['F2X', 'Free To X'],
    ['A2A', 'A2A E-Moving'],
    ['A2C', 'A2A E-Moving'],
    ['ACE', 'Acea'],
    ['DUF', 'Duferco Energia'],
    ['PWY', 'Powy'],
    ['ATE', 'Atlante'],
    ['HRA', 'Hera'],
    ['IOY', 'IONITY'],
    ['ION', 'IONITY'],
    ['ASM', 'Neogy (Alperia)'],
    ['ASS', 'AGSM AIM'],
    ['ONS', 'On Electric Charge'],
    ['2ZG', 'Wroom / 2ZG'],
    ['TES', 'Tesla Supercharger'],
    ['CPI', 'ChargePoint'],
    ['GES', 'Rete EV Italia']
];

const OPERATOR_KEYWORDS = [
    [/tesla/i, 'Tesla Supercharger'],
    [/ionity/i, 'IONITY'],
    [/free\s*to\s*x/i, 'Free To X'],
    [/ewiva/i, 'Ewiva'],
    [/atlante/i, 'Atlante'],
    [/powy/i, 'Powy'],
    [/be\s*charge|plenitude/i, 'Plenitude (Be Charge)'],
    [/enel\s*x/i, 'Enel X Way']
];

const STANDARD_MAP = {
    IEC_62196_T2_COMBO: 'CCS2',
    IEC_62196_T2: 'Type 2',
    CHADEMO: 'CHAdeMO',
    IEC_62196_T3A: 'Type 3A',
    DOMESTIC_F: 'Schuko',
    IEC_62196_T1_COMBO: 'CCS1',
    IEC_62196_T1: 'Type 1'
};

function parseCsvLine(line) {
    if (typeof line !== 'string') return [];
    const cols = [];
    let cur = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                cur += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === ',' && !inQuotes) {
            cols.push(cur);
            cur = '';
        } else if (ch !== '\r') {
            cur += ch;
        }
    }
    cols.push(cur);
    return cols;
}

function parsePowerKw(raw) {
    if (raw === null || raw === undefined) return 22;
    const parts = String(raw).split(/[,;/]+/);
    let maxWatts = 0;

    for (const part of parts) {
        const num = Number.parseFloat(part.trim());
        if (Number.isFinite(num) && num > maxWatts) {
            maxWatts = num;
        }
    }

    if (maxWatts <= 0) return 22;
    const kw = maxWatts / 1000;
    return kw >= 10 ? Math.round(kw) : Number(kw.toFixed(1));
}

function decodeOperator(idEvse, nomeLocation) {
    const evse = String(idEvse || '').trim().toUpperCase();
    const match = evse.match(/^IT\*?([A-Z0-9]+)/);
    if (match) {
        const code = match[1];
        for (const [prefix, label] of OPERATOR_PREFIXES) {
            if (code.startsWith(prefix)) {
                return label;
            }
        }
    }

    const nameStr = String(nomeLocation || '');
    for (const [regex, label] of OPERATOR_KEYWORDS) {
        if (regex.test(nameStr)) {
            return label;
        }
    }

    return 'Ricarica EV';
}

function normalizeConnectorStandard(raw) {
    if (!raw || typeof raw !== 'string') return ['Type 2'];
    const parts = raw
        .split(/[,;/]+/)
        .map((p) => p.trim().toUpperCase())
        .filter(Boolean);

    const normalized = [];
    for (const part of parts) {
        const mapped = STANDARD_MAP[part] || part;
        if (!normalized.includes(mapped)) {
            normalized.push(mapped);
        }
    }
    return normalized.length > 0 ? normalized : ['Type 2'];
}

function normalizeCurrentType(raw) {
    const s = String(raw || '').trim().toUpperCase();
    if (s.includes('DC')) return 'DC';
    if (s.includes('AC')) return 'AC';
    return 'AC';
}

function isSerialLikeName(name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) return true;
    if (/^(LOC|IT\*)/i.test(trimmed)) return true;
    if (!/\s/.test(trimmed) && (trimmed.match(/\d/g) || []).length >= 4) return true;
    return false;
}

function getPowerBand(kw) {
    if (kw >= 150) return 'Ultra-Fast';
    if (kw >= 50) return 'Fast';
    if (kw >= 11) return 'Quick';
    return 'Slow';
}

function isItalianCoordinate(lat, lon) {
    return (
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        lat >= 35.5 &&
        lat <= 47.1 &&
        lon >= 6.6 &&
        lon <= 18.5
    );
}

function aggregateEvRows(lines) {
    if (!Array.isArray(lines) || lines.length < 2) return [];

    const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    const idx = {};
    headers.forEach((h, i) => {
        idx[h] = i;
    });

    const getField = (cols, name) => {
        const pos = idx[name];
        return pos !== undefined && pos < cols.length ? String(cols[pos] || '').trim() : '';
    };

    const locationsMap = new Map();

    for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (!line || !line.trim()) continue;

        const cols = parseCsvLine(line);
        const pubStatus = getField(cols, 'stato_di_pubblicazione');
        if (pubStatus && pubStatus.toUpperCase() !== 'PUBLISHED') {
            continue;
        }

        const latRaw = getField(cols, 'latitudine_evse') || getField(cols, 'y');
        const lonRaw = getField(cols, 'longitudine_evse') || getField(cols, 'x');
        const lat = Number.parseFloat(latRaw);
        const lon = Number.parseFloat(lonRaw);
        if (!isItalianCoordinate(lat, lon)) continue;

        const rawIdLoc = getField(cols, 'id_location');
        const idPun = (rawIdLoc || `${lat.toFixed(5)}_${lon.toFixed(5)}`).substring(0, 120);

        const rawNome = getField(cols, 'nome_location');
        const idEvse = getField(cols, 'id_evse');
        const indirizzo = getField(cols, 'indirizzo').substring(0, 300);
        const comune = (getField(cols, 'comune') || getField(cols, 'citta')).substring(0, 120);
        const provincia = getField(cols, 'provincia').substring(0, 80);
        const orario = getField(cols, 'orario_d_apertura').substring(0, 120);
        const kw = parsePowerKw(getField(cols, 'potenza_erogabile'));
        const corrente = normalizeCurrentType(getField(cols, 'tipologia_di_alimentazione'));
        const standards = normalizeConnectorStandard(getField(cols, 'standard_del_connettore'));
        const countConn = Math.max(1, Number.parseInt(getField(cols, 'numero_connettori'), 10) || 1);
        const operatore = decodeOperator(idEvse, rawNome);

        let entry = locationsMap.get(idPun);
        if (!entry) {
            const cleanNome = isSerialLikeName(rawNome)
                ? `${operatore} — ${indirizzo || comune || 'Punto di Ricarica'}`
                : rawNome;

            const isHighway =
                operatore === 'Free To X' ||
                /\b(autostrada|area di servizio|ads\b|a\d{1,2}\s*-)/i.test(`${cleanNome} ${indirizzo}`);

            entry = {
                id_pun: idPun,
                nome: cleanNome.substring(0, 250),
                operatore: operatore.substring(0, 100),
                indirizzo: indirizzo || null,
                comune: comune || null,
                provincia: provincia || null,
                lat,
                lon,
                potenza_max_kw: kw,
                punti_ricarica: 0,
                orario_apertura: orario || 'Aperto 24/7',
                autostradale: isHighway,
                connectorsMap: new Map()
            };
            locationsMap.set(idPun, entry);
        } else if (operatore !== 'Ricarica EV' && entry.operatore === 'Ricarica EV') {
            entry.operatore = operatore.substring(0, 100);
        }

        if (kw > entry.potenza_max_kw) {
            entry.potenza_max_kw = kw;
        }
        entry.punti_ricarica = Math.min(999, entry.punti_ricarica + 1);

        for (const std of standards) {
            const connKey = `${std}|${kw}|${corrente}`;
            const existing = entry.connectorsMap.get(connKey);
            if (existing) {
                existing.count += countConn;
            } else {
                entry.connectorsMap.set(connKey, {
                    tipo: std,
                    kw,
                    corrente,
                    count: countConn
                });
            }
        }
    }

    const aggregated = [];
    for (const entry of locationsMap.values()) {
        const connettori = Array.from(entry.connectorsMap.values()).sort(
            (a, b) => b.kw - a.kw || a.tipo.localeCompare(b.tipo)
        );
        aggregated.push({
            id_pun: entry.id_pun,
            nome: entry.nome,
            operatore: entry.operatore,
            indirizzo: entry.indirizzo,
            comune: entry.comune,
            provincia: entry.provincia,
            lat: entry.lat,
            lon: entry.lon,
            potenza_max_kw: entry.potenza_max_kw,
            fascia_potenza: getPowerBand(entry.potenza_max_kw),
            punti_ricarica: Math.max(1, Math.min(999, entry.punti_ricarica)),
            connettori,
            orario_apertura: entry.orario_apertura,
            autostradale: entry.autostradale
        });
    }

    return aggregated;
}

async function runEvImport({ closePool = true, csvUrl = DEFAULT_CSV_URL } = {}) {
    const pool = require('../db');
    console.log(`⚡ Download dataset PUN colonnine EV da ${csvUrl}...`);
    const response = await fetch(csvUrl, {
        headers: { 'User-Agent': 'FuelMapItalia/1.0' }
    });
    if (!response.ok) {
        throw new Error(`Errore download CSV PUN: HTTP ${response.status}`);
    }

    const csvText = await response.text();
    const lines = csvText.split('\n');
    console.log(`📄 Righe CSV scaricate: ${lines.length}. Aggregazione stazioni...`);

    const stations = aggregateEvRows(lines);
    console.log(`🔌 Colonnine EV uniche aggregate: ${stations.length}`);

    const BATCH_SIZE = 400;
    let imported = 0;

    for (let i = 0; i < stations.length; i += BATCH_SIZE) {
        const batch = stations.slice(i, i + BATCH_SIZE);
        const values = [];
        const placeholders = [];

        batch.forEach((s, idx) => {
            const base = idx * 14;
            placeholders.push(
                `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, ST_SetSRID(ST_MakePoint($${base + 7}, $${base + 8}), 4326)::geography, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12}::jsonb, $${base + 13}, $${base + 14})`
            );
            values.push(
                s.id_pun,
                s.nome,
                s.operatore,
                s.indirizzo,
                s.comune,
                s.provincia,
                s.lon,
                s.lat,
                s.potenza_max_kw,
                s.fascia_potenza,
                s.punti_ricarica,
                JSON.stringify(s.connettori),
                s.orario_apertura,
                s.autostradale
            );
        });

        await pool.query(
            `
            INSERT INTO colonnine_ev (
                id_pun, nome, operatore, indirizzo, comune, provincia,
                posizione, potenza_max_kw, fascia_potenza, punti_ricarica,
                connettori, orario_apertura, autostradale
            )
            VALUES ${placeholders.join(', ')}
            ON CONFLICT (id_pun) DO UPDATE SET
                nome = EXCLUDED.nome,
                operatore = EXCLUDED.operatore,
                indirizzo = EXCLUDED.indirizzo,
                comune = EXCLUDED.comune,
                provincia = EXCLUDED.provincia,
                posizione = EXCLUDED.posizione,
                potenza_max_kw = EXCLUDED.potenza_max_kw,
                fascia_potenza = EXCLUDED.fascia_potenza,
                punti_ricarica = EXCLUDED.punti_ricarica,
                connettori = EXCLUDED.connettori,
                orario_apertura = EXCLUDED.orario_apertura,
                autostradale = EXCLUDED.autostradale,
                ultimo_aggiornamento = NOW()
            `,
            values
        );

        imported += batch.length;
        if (imported % 4000 === 0 || imported === stations.length) {
            console.log(`   ...importate ${imported}/${stations.length} colonnine`);
        }
    }

    console.log(`✅ Importazione completata: ${imported} colonnine EV attive in Supabase.`);
    if (closePool) {
        await pool.end();
    }
    return imported;
}

if (require.main === module) {
    runEvImport({ closePool: true }).catch((err) => {
        console.error('❌ Errore importazione colonnine EV:', err.message);
        process.exit(1);
    });
}

module.exports = {
    parseCsvLine,
    parsePowerKw,
    decodeOperator,
    normalizeConnectorStandard,
    aggregateEvRows,
    runEvImport
};
