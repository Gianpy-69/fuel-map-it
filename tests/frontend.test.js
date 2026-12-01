'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
    OfflineCache,
    NavigationHelper,
    formatReverseAddress,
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

test('NavigationHelper: Google Maps multi-tappa (fino a 9), Waze, Apple Maps e Android geo', () => {
    const start = { lat: 40.8518, lon: 14.2681 };
    const dest = { lat: 41.9028, lon: 12.4964 };
    const stop1 = { lat: 41.1, lon: 14.0, progressioneKm: 60, nome: 'Free To X Caserta' };
    const stop2 = { lat: 41.5, lon: 13.7, progressioneKm: 130, nome: 'Free To X Teano' };
    const stop3 = { lat: 41.7, lon: 13.1, progressioneKm: 190, nome: 'Free To X Frascati' };

    // Passiamo in ordine inverso: deve riordinare per progressioneKm
    const gmapsAll = NavigationHelper.buildNavigationUrl('google_maps', {
        station: stop1,
        routeStart: start,
        routeDest: dest,
        pitStops: [stop3, stop1, stop2],
        isRouteMode: true,
        routeMode: 'all_stops'
    });
    const parsedAll = new URL(gmapsAll);
    assert.equal(parsedAll.origin + parsedAll.pathname, 'https://www.google.com/maps/dir/');
    assert.equal(parsedAll.searchParams.get('origin'), '40.8518,14.2681');
    assert.equal(parsedAll.searchParams.get('destination'), '41.9028,12.4964');
    assert.equal(
        parsedAll.searchParams.get('waypoints'),
        '41.1,14|41.5,13.7|41.7,13.1'
    );

    // Clamping max 9 tappe intermedie
    const twelveStops = Array.from({ length: 12 }, (_, idx) => ({
        lat: 41 + idx * 0.05,
        lon: 13 + idx * 0.05,
        progressioneKm: (idx + 1) * 20
    }));
    const gmapsClamped = new URL(NavigationHelper.buildNavigationUrl('google_maps', {
        station: twelveStops[0],
        routeStart: start,
        routeDest: dest,
        pitStops: twelveStops,
        isRouteMode: true,
        routeMode: 'all_stops'
    }));
    assert.equal(gmapsClamped.searchParams.get('waypoints').split('|').length, 9);

    // Single stop su Google Maps
    const gmapsSingle = new URL(NavigationHelper.buildNavigationUrl('google_maps', {
        station: stop2,
        routeStart: start,
        routeDest: dest,
        pitStops: [stop1, stop2, stop3],
        isRouteMode: true,
        routeMode: 'single_stop'
    }));
    assert.equal(gmapsSingle.searchParams.get('waypoints'), '41.5,13.7');

    // Fuori percorso su Google Maps
    const gmapsDirect = new URL(NavigationHelper.buildNavigationUrl('google_maps', {
        station: stop1,
        isRouteMode: false
    }));
    assert.equal(gmapsDirect.searchParams.get('destination'), '41.1,14');
    assert.equal(gmapsDirect.searchParams.get('waypoints'), null);

    // Waze, Apple Maps e geo Android
    assert.equal(
        NavigationHelper.buildNavigationUrl('waze', { station: stop1 }),
        'https://waze.com/ul?ll=41.1,14&navigate=yes'
    );
    assert.equal(
        NavigationHelper.buildNavigationUrl('apple_maps', { station: stop1 }),
        'https://maps.apple.com/?daddr=41.1,14&dirflg=d'
    );
    assert.equal(
        NavigationHelper.buildNavigationUrl('geo', { station: stop1 }),
        'geo:41.1,14?q=41.1,14(Free%20To%20X%20Caserta)'
    );
});

test('UI Navigatore, Cron settimanale EV e Play Store Breve Descrizione <= 80 char', () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
    assert.ok(indexHtml.includes('id="navPickerOverlay"'), 'Manca #navPickerOverlay in index.html');
    assert.ok(indexHtml.includes('id="selectDefaultNav"'), 'Manca #selectDefaultNav in index.html');

    const schedulerJs = fs.readFileSync(path.join(ROOT, 'server/cron/scheduler.js'), 'utf8');
    assert.ok(schedulerJs.includes('runEvImport'), 'Manca runEvImport in scheduler.js');
    assert.ok(schedulerJs.includes('UPDATE colonnine_ev'), 'Manca riapertura colonnine_ev in scheduler.js');

    const storeText = fs.readFileSync(path.join(ROOT, 'store-assets/playstore-scheda-testi.md'), 'utf8');
    const shortMatch = storeText.match(/## Breve Descrizione \(Max 80 caratteri\)\r?\n([^\r\n]+)/);
    assert.ok(shortMatch, 'Breve Descrizione non trovata in playstore-scheda-testi.md');
    const shortDesc = shortMatch[1].trim();
    assert.ok(shortDesc.length > 0 && shortDesc.length <= 80, `Breve descrizione lunga ${shortDesc.length} (> 80)`);
    assert.ok(storeText.includes('colonnine'), 'Scheda Play Store deve includere le colonnine EV');
});

test('formatReverseAddress e controlli percorso GPS / Scegli su mappa / Inverti', () => {
    assert.equal(
        formatReverseAddress(
            { address: { road: 'Via Toledo', house_number: '12', city: 'Napoli' } },
            40.84,
            14.25
        ),
        'Via Toledo 12, Napoli'
    );
    assert.equal(
        formatReverseAddress({ address: { town: 'Caserta' } }, 41.07, 14.33),
        'Caserta'
    );
    assert.equal(
        formatReverseAddress(null, 41.90281, 12.49637),
        '41.9028, 12.4964'
    );

    const indexHtml = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
    for (const id of [
        'btnRouteStartGps',
        'btnRouteStartMap',
        'btnRouteDestMap',
        'btnRouteSwap',
        'mapPickerBanner'
    ]) {
        assert.ok(indexHtml.includes(`id="${id}"`), `Manca #${id} in index.html`);
    }

    const mapJs = fs.readFileSync(path.join(ROOT, 'public/js/map.js'), 'utf8');
    assert.ok(mapJs.includes('isPickingPoint'), 'Manca isPickingPoint in map.js');
    assert.ok(mapJs.includes('startPointPick'), 'Manca startPointPick in map.js');
});
