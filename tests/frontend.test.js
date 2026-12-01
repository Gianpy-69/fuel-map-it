'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
    OfflineCache,
    normalizeSuggestionLabel,
    uniqueSearchSuggestions
} = require('../public/js/api.js');

const ROOT = path.join(__dirname, '..');

test('OfflineCache.haversineMeters calcola distanza accurata', () => {
    assert.equal(OfflineCache.haversineMeters(41.9028, 12.4964, 41.9028, 12.4964), 0);

    // Roma -> Milano è circa 477 km in linea d'aria
    const meters = OfflineCache.haversineMeters(41.9028, 12.4964, 45.4642, 9.1900);
    const km = meters / 1000;
    assert.ok(km > 470 && km < 485, `Distanza attesa ~477 km, ottenuta ${km.toFixed(1)} km`);
});

test('normalizeSuggestionLabel e uniqueSearchSuggestions deduplicano e limitano a 6 risultati', () => {
    assert.equal(normalizeSuggestionLabel('Città di Castello!'), 'citta di castello');

    const raw = [
        { title: 'Roma', subtitle: 'Lazio', lat: 41.9, lon: 12.5 },
        { title: 'roma', subtitle: 'Lazio', lat: 41.9, lon: 12.5 }, // duplicato
        { title: 'Invalid', subtitle: 'X', lat: Number.NaN, lon: 12.5 }, // NaN scartato
        { title: 'Milano', subtitle: 'Lombardia', lat: 45.46, lon: 9.19 },
        { title: 'Napoli', subtitle: 'Campania', lat: 40.85, lon: 14.27 },
        { title: 'Torino', subtitle: 'Piemonte', lat: 45.07, lon: 7.68 },
        { title: 'Bologna', subtitle: 'Emilia-Romagna', lat: 44.49, lon: 11.34 },
        { title: 'Firenze', subtitle: 'Toscana', lat: 43.77, lon: 11.25 },
        { title: 'Venezia', subtitle: 'Veneto', lat: 45.44, lon: 12.31 }
    ];

    const unique = uniqueSearchSuggestions(raw);
    assert.equal(unique.length, 6);
    assert.deepEqual(
        unique.map(x => x.title),
        ['Roma', 'Milano', 'Napoli', 'Torino', 'Bologna', 'Firenze']
    );
});

test('Anti-regressione frontend: nessun metodo inesistente o duplicato morto', () => {
    const appJs = fs.readFileSync(path.join(ROOT, 'public/js/app.js'), 'utf8');
    const mapJs = fs.readFileSync(path.join(ROOT, 'public/js/map.js'), 'utf8');

    assert.equal(appJs.includes('applyFuelFilter'), false, 'Trovata chiamata orfana applyFuelFilter');
    assert.equal(appJs.includes('haversineKm'), false, 'Trovata chiamata errata haversineKm');
    assert.equal(mapJs.includes('drawRefuelZone('), false, 'Trovato metodo duplicato drawRefuelZone');
});

test('Service Worker: ignora cross-origin e tutti gli asset in STATIC_ASSETS esistono in public/', () => {
    const swJs = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
    assert.ok(swJs.includes('url.origin !== self.location.origin'), 'Guard cross-origin mancante in sw.js');

    const match = swJs.match(/const STATIC_ASSETS = \[([\s\S]*?)\];/);
    assert.ok(match, 'STATIC_ASSETS non trovato in sw.js');

    const paths = [...match[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
    assert.ok(paths.length > 0);

    for (const assetPath of paths) {
        if (assetPath === '/') continue;
        const diskPath = path.join(ROOT, 'public', assetPath.replace(/^\//, ''));
        assert.ok(fs.existsSync(diskPath), `Asset mancante in public/: ${assetPath}`);
    }
});
