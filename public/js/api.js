'use strict';

const isNativeApp = typeof window !== 'undefined' && (
    window.Capacitor !== undefined ||
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'ionic:'
);

// Cache offline persistente in IndexedDB per distributori e storico prezzi
const OfflineCache = {
    DB_NAME: 'fuelmap_offline_db',
    DB_VERSION: 2,
    MAX_STATIONS: 3000,
    _dbPromise: null,

    open() {
        if (typeof indexedDB === 'undefined') {
            return Promise.resolve(null);
        }
        if (this._dbPromise) return this._dbPromise;

        this._dbPromise = new Promise((resolve) => {
            try {
                const req = indexedDB.open(this.DB_NAME, this.DB_VERSION);
                req.onupgradeneeded = (e) => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains('stations')) {
                        db.createObjectStore('stations', { keyPath: 'id' });
                    }
                    if (!db.objectStoreNames.contains('storico')) {
                        db.createObjectStore('storico', { keyPath: 'id' });
                    }
                    if (!db.objectStoreNames.contains('chargers')) {
                        db.createObjectStore('chargers', { keyPath: 'id' });
                    }
                };
                req.onsuccess = (e) => resolve(e.target.result);
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
        return this._dbPromise;
    },

    haversineMeters(lat1, lon1, lat2, lon2) {
        const R = 6371000;
        const toRad = (deg) => (deg * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    },

    async saveStations(stations) {
        if (!Array.isArray(stations) || stations.length === 0) return;
        const db = await this.open();
        if (!db) return;

        try {
            const tx = db.transaction('stations', 'readwrite');
            const store = tx.objectStore('stations');
            const now = Date.now();
            stations.forEach((s) => {
                if (s && s.id !== undefined && s.id !== null) {
                    store.put({ ...s, _cachedAt: now });
                }
            });

            // Mantieni il numero di record entro MAX_STATIONS
            const countReq = store.count();
            countReq.onsuccess = () => {
                if (countReq.result <= this.MAX_STATIONS) return;
                const getAllReq = store.getAll();
                getAllReq.onsuccess = () => {
                    const all = (getAllReq.result || []).sort(
                        (a, b) => (a._cachedAt || 0) - (b._cachedAt || 0)
                    );
                    const excess = all.length - this.MAX_STATIONS;
                    for (let i = 0; i < excess; i++) {
                        store.delete(all[i].id);
                    }
                };
            };
        } catch {
            // Ignora errori di quota o transazione
        }
    },

    async getNearbyStations(lat, lon, raggio = 10000, filters = {}) {
        const db = await this.open();
        if (!db) return { distributori: [], offline: true };

        return new Promise((resolve) => {
            try {
                const tx = db.transaction('stations', 'readonly');
                const store = tx.objectStore('stations');
                const req = store.getAll();

                req.onsuccess = () => {
                    const all = req.result || [];
                    const maxR = Math.min(Number(raggio) || 10000, 50000);
                    const fuel = filters.carburante ? String(filters.carburante).toLowerCase() : null;
                    const q = filters.q ? String(filters.q).trim().toLowerCase() : null;
                    let latestCache = 0;

                    const matched = [];
                    for (const s of all) {
                        const sLat = parseFloat(s.lat);
                        const sLon = parseFloat(s.lon);
                        if (!Number.isFinite(sLat) || !Number.isFinite(sLon)) continue;

                        const dist = this.haversineMeters(lat, lon, sLat, sLon);
                        if (dist > maxR) continue;

                        if (filters.soloAperti && s.stato === 'chiuso') continue;
                        if (fuel && ['benzina', 'diesel', 'gpl', 'metano'].includes(fuel)) {
                            if (s[`${fuel}_disponibile`] === false) continue;
                            if (s[`${fuel}_disponibile`] !== true && !s[`prezzo_${fuel}`]) continue;
                        }
                        if (q) {
                            const hay = `${s.nome || ''} ${s.bandiera || ''} ${s.indirizzo || ''} ${s.comune || ''}`.toLowerCase();
                            if (!hay.includes(q)) continue;
                        }

                        if ((s._cachedAt || 0) > latestCache) latestCache = s._cachedAt;
                        matched.push({ ...s, distanza_m: Math.round(dist) });
                    }

                    matched.sort((a, b) => a.distanza_m - b.distanza_m);
                    resolve({
                        distributori: matched.slice(0, 500),
                        offline: true,
                        cachedAt: latestCache || null
                    });
                };

                req.onerror = () => resolve({ distributori: [], offline: true });
            } catch {
                resolve({ distributori: [], offline: true });
            }
        });
    },

    async getStationById(id) {
        const db = await this.open();
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction('stations', 'readonly');
                const store = tx.objectStore('stations');
                const numId = Number(id);
                const req = store.get(Number.isFinite(numId) ? numId : id);
                req.onsuccess = () => {
                    if (req.result) return resolve({ ...req.result, offline: true });
                    const reqStr = store.get(String(id));
                    reqStr.onsuccess = () => resolve(reqStr.result ? { ...reqStr.result, offline: true } : null);
                    reqStr.onerror = () => resolve(null);
                };
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
    },

    async saveStorico(id, data) {
        if (!data) return;
        const db = await this.open();
        if (!db) return;
        try {
            const tx = db.transaction('storico', 'readwrite');
            tx.objectStore('storico').put({ id: String(id), data, _cachedAt: Date.now() });
        } catch {}
    },

    async getStorico(id) {
        const db = await this.open();
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction('storico', 'readonly');
                const req = tx.objectStore('storico').get(String(id));
                req.onsuccess = () => resolve(req.result ? { ...req.result.data, offline: true } : null);
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
    },

    async saveChargers(chargers) {
        if (!Array.isArray(chargers) || chargers.length === 0) return;
        const db = await this.open();
        if (!db) return;
        try {
            const tx = db.transaction('chargers', 'readwrite');
            const store = tx.objectStore('chargers');
            const now = Date.now();
            chargers.forEach((c) => {
                if (c && c.id !== undefined && c.id !== null) {
                    store.put({ ...c, tipo: 'ev', _cachedAt: now });
                }
            });

            const countReq = store.count();
            countReq.onsuccess = () => {
                if (countReq.result <= this.MAX_STATIONS) return;
                const getAllReq = store.getAll();
                getAllReq.onsuccess = () => {
                    const all = (getAllReq.result || []).sort(
                        (a, b) => (a._cachedAt || 0) - (b._cachedAt || 0)
                    );
                    const excess = all.length - this.MAX_STATIONS;
                    for (let i = 0; i < excess; i++) {
                        store.delete(all[i].id);
                    }
                };
            };
        } catch {}
    },

    async getNearbyChargers(lat, lon, raggio = 10000, filters = {}) {
        const db = await this.open();
        if (!db) return { colonnine: [], offline: true };

        return new Promise((resolve) => {
            try {
                const tx = db.transaction('chargers', 'readonly');
                const req = tx.objectStore('chargers').getAll();
                req.onsuccess = () => {
                    const all = req.result || [];
                    const maxR = Math.min(Number(raggio) || 10000, 50000);
                    const minKw = Number(filters.minKw) || 0;
                    const q = filters.q ? String(filters.q).trim().toLowerCase() : null;
                    let latestCache = 0;
                    const matched = [];

                    for (const c of all) {
                        const cLat = parseFloat(c.lat);
                        const cLon = parseFloat(c.lon);
                        if (!Number.isFinite(cLat) || !Number.isFinite(cLon)) continue;
                        const dist = this.haversineMeters(lat, lon, cLat, cLon);
                        if (dist > maxR) continue;
                        if (filters.soloAperti && c.stato === 'chiuso') continue;
                        if (minKw > 0 && Number(c.potenza_max_kw || 0) < minKw) continue;
                        if (q) {
                            const hay = `${c.nome || ''} ${c.operatore || ''} ${c.indirizzo || ''} ${c.comune || ''}`.toLowerCase();
                            if (!hay.includes(q)) continue;
                        }
                        if ((c._cachedAt || 0) > latestCache) latestCache = c._cachedAt;
                        matched.push({ ...c, tipo: 'ev', distanza_m: Math.round(dist) });
                    }

                    matched.sort((a, b) => a.distanza_m - b.distanza_m);
                    resolve({
                        colonnine: matched.slice(0, 500),
                        offline: true,
                        cachedAt: latestCache || null
                    });
                };
                req.onerror = () => resolve({ colonnine: [], offline: true });
            } catch {
                resolve({ colonnine: [], offline: true });
            }
        });
    },

    async getChargerById(id) {
        const db = await this.open();
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction('chargers', 'readonly');
                const store = tx.objectStore('chargers');
                const numId = Number(id);
                const req = store.get(Number.isFinite(numId) ? numId : id);
                req.onsuccess = () => {
                    if (req.result) return resolve({ ...req.result, tipo: 'ev', offline: true });
                    const reqStr = store.get(String(id));
                    reqStr.onsuccess = () => resolve(reqStr.result ? { ...reqStr.result, tipo: 'ev', offline: true } : null);
                    reqStr.onerror = () => resolve(null);
                };
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
    }
};

function normalizeSuggestionLabel(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase('it-IT')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

function uniqueSearchSuggestions(items) {
    const seen = new Set();
    const unique = [];

    for (const item of items) {
        if (!Number.isFinite(item.lat) || !Number.isFinite(item.lon)) continue;

        const key = `${normalizeSuggestionLabel(item.title)}|${normalizeSuggestionLabel(item.subtitle)}`;
        if (seen.has(key)) continue;

        seen.add(key);
        unique.push(item);
        if (unique.length === 6) break;
    }

    return unique;
}

const API = {
    baseUrl: isNativeApp ? 'https://fuel-map-it.onrender.com' : '',

    async getDistributoriVicini(
        lat,
        lon,
        raggio = 10000,
        filters = {}
    ) {
        const params = new URLSearchParams({
            lat: String(lat),
            lon: String(lon),
            raggio: String(raggio)
        });

        if (filters.carburante) {
            params.append(
                'carburante',
                String(filters.carburante)
            );
        }

        if (filters.soloAperti) {
            params.append('solo_aperti', 'true');
        }

        if (filters.q) {
            params.append('q', String(filters.q));
        }

        const url =
            `${this.baseUrl}/api/distributori/vicini?` +
            params.toString();

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            const cachedOffline = await OfflineCache.getNearbyStations(lat, lon, raggio, filters);
            if (cachedOffline.distributori.length > 0) {
                return cachedOffline;
            }
        }

        const controller = typeof AbortController === 'function'
            ? new AbortController()
            : null;
        const timeoutId = controller
            ? setTimeout(() => controller.abort(), 75000)
            : null;

        try {
            const response = await fetch(
                url,
                controller ? { signal: controller.signal } : undefined
            );
            if (!response.ok) {
                throw new Error(`Errore API: ${response.status}`);
            }
            const data = await response.json();
            if (Array.isArray(data?.distributori)) {
                OfflineCache.saveStations(data.distributori);
            }
            return data;
        } catch (err) {
            const cached = await OfflineCache.getNearbyStations(lat, lon, raggio, filters);
            if (cached.distributori.length > 0) {
                return cached;
            }
            throw err;
        } finally {
            if (timeoutId !== null) {
                clearTimeout(timeoutId);
            }
        }
    },

    async getDistributore(id) {
        try {
            const response = await fetch(
                `${this.baseUrl}/api/distributori/${id}`
            );
            if (!response.ok) {
                throw new Error(`Errore API: ${response.status}`);
            }
            const data = await response.json();
            if (data && data.id) {
                OfflineCache.saveStations([data]);
            }
            return data;
        } catch (err) {
            const cached = await OfflineCache.getStationById(id);
            if (cached) return cached;
            throw err;
        }
    },

    async getStoricoDistributore(id) {
        try {
            const response = await fetch(
                `${this.baseUrl}/api/distributori/${id}/storico`
            );
            if (!response.ok) {
                throw new Error(`Errore API: ${response.status}`);
            }
            const data = await response.json();
            if (data) {
                OfflineCache.saveStorico(id, data);
            }
            return data;
        } catch (err) {
            const cached = await OfflineCache.getStorico(id);
            if (cached) return cached;
            throw err;
        }
    },

    async getDistributoriSuPercorso(
        geojson,
        carburante = 'benzina',
        preferenza = 'tutte',
        autonomiaKm = 250,
        includiChiusi = false
    ) {
        const payload = {
            geojson,
            carburante,
            preferenza,
            autonomia_km: autonomiaKm,
            buffer_m: 2500,
            includi_chiusi: includiChiusi
        };

        const response = await fetch(
            `${this.baseUrl}/api/distributori/percorso`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            }
        );

        if (!response.ok) {
            let errorMessage =
                `Errore calcolo percorso: ${response.status}`;

            try {
                const errorBody = await response.json();

                if (
                    errorBody &&
                    typeof errorBody.errore === 'string'
                ) {
                    errorMessage = errorBody.errore;
                }
            } catch {
                // Mantiene il messaggio HTTP predefinito.
            }

            throw new Error(errorMessage);
        }

        return response.json();
    },

    async getSearchSuggestions(query, { signal } = {}) {
        const q = typeof query === 'string' ? query.trim() : '';
        if (q.length < 2) return [];

        try {
            const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10&bbox=6.6,35.5,18.5,47.1`;
            const res = await fetch(url, signal ? { signal } : undefined);
            if (!res.ok) throw new Error(`Photon status ${res.status}`);
            const data = await res.json();

            if (!data || !Array.isArray(data.features)) return [];

            const suggestions = data.features.map(f => {
                const p = f.properties || {};
                const coords = f.geometry?.coordinates || [];
                const subtitleParts = [p.street, p.city, p.state].filter(Boolean);
                const title = p.name || p.street || p.city || 'Luogo';
                const subtitle = subtitleParts.filter(s => s.toLowerCase() !== title.toLowerCase()).join(', ') || 'Italia';

                const isCity = p.type === 'city';
                const isStreet = p.type === 'street';
                const icon = isCity ? '🏙️' : (isStreet ? '🛣️' : '📍');

                return {
                    title,
                    subtitle,
                    icon,
                    kind: isCity ? 'Città' : (isStreet ? 'Via' : 'Luogo'),
                    lat: coords[1],
                    lon: coords[0]
                };
            }).filter(item => Number.isFinite(item.lat) && Number.isFinite(item.lon));

            return uniqueSearchSuggestions(suggestions);
        } catch (err) {
            if (err?.name === 'AbortError') return [];

            try {
                const fallbackUrl = 'https://nominatim.openstreetmap.org/search?' +
                    new URLSearchParams({
                        format: 'jsonv2',
                        q: `${q}, Italia`,
                        limit: '5',
                        countrycodes: 'it',
                        addressdetails: '1'
                    }).toString();

                const resFallback = await fetch(fallbackUrl, {
                    headers: { Accept: 'application/json' },
                    ...(signal ? { signal } : {})
                });
                if (!resFallback.ok) return [];
                const dataFallback = await resFallback.json();
                if (!Array.isArray(dataFallback)) return [];

                return uniqueSearchSuggestions(dataFallback.map(item => {
                    const parts = (item.display_name || '').split(',');
                    const kind = ['city', 'town', 'village', 'municipality'].includes(item.type)
                        ? 'Città'
                        : (item.type === 'road' ? 'Via' : 'Luogo');
                    return {
                        title: parts[0]?.trim() || item.name || 'Luogo',
                        subtitle: parts.slice(1, 3).map(s => s.trim()).join(', ') || 'Italia',
                        icon: kind === 'Città' ? '🏙️' : (kind === 'Via' ? '🛣️' : '📍'),
                        kind,
                        lat: parseFloat(item.lat),
                        lon: parseFloat(item.lon)
                    };
                }).filter(item => Number.isFinite(item.lat) && Number.isFinite(item.lon)));
            } catch (fallbackErr) {
                if (fallbackErr?.name === 'AbortError') return [];
                return [];
            }
        }
    },

    async geocode(query) {
        const normalizedQuery =
            typeof query === 'string'
                ? query.trim()
                : '';

        if (normalizedQuery.length < 2) {
            throw new Error(
                'Inserisci almeno due caratteri per la ricerca'
            );
        }

        const url =
            'https://nominatim.openstreetmap.org/search?' +
            new URLSearchParams({
                format: 'jsonv2',
                q: `${normalizedQuery}, Italia`,
                limit: '1',
                countrycodes: 'it',
                addressdetails: '1'
            }).toString();

        const response = await fetch(url, {
            headers: {
                Accept: 'application/json'
            }
        });

        if (!response.ok) {
            throw new Error(
                'Errore durante la geocodifica della città'
            );
        }

        const data = await response.json();

        if (!Array.isArray(data) || data.length === 0) {
            throw new Error(
                `Città "${normalizedQuery}" non trovata`
            );
        }

        const firstResult = data[0];
        const latitude = Number.parseFloat(firstResult.lat);
        const longitude = Number.parseFloat(firstResult.lon);

        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude)
        ) {
            throw new Error(
                'Coordinate restituite non valide'
            );
        }

        return {
            lat: latitude,
            lon: longitude,
            nome: firstResult.display_name
        };
    },

    async reverseGeocode(lat, lon) {
        const numLat = Number(lat);
        const numLon = Number(lon);
        const fallbackName = `${numLat.toFixed(4)}, ${numLon.toFixed(4)}`;

        if (!Number.isFinite(numLat) || !Number.isFinite(numLon)) {
            return { lat: numLat, lon: numLon, nome: fallbackName };
        }

        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 4000) : null;

        try {
            const params = new URLSearchParams({
                format: 'jsonv2',
                lat: String(numLat),
                lon: String(numLon),
                zoom: '16',
                addressdetails: '1'
            });
            const response = await fetch(
                `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
                {
                    headers: { Accept: 'application/json' },
                    ...(controller ? { signal: controller.signal } : {})
                }
            );
            if (!response.ok) {
                return { lat: numLat, lon: numLon, nome: fallbackName };
            }
            const data = await response.json();
            return {
                lat: numLat,
                lon: numLon,
                nome: formatReverseAddress(data, numLat, numLon)
            };
        } catch {
            return { lat: numLat, lon: numLon, nome: fallbackName };
        } finally {
            if (timeoutId !== null) clearTimeout(timeoutId);
        }
    },

    async getOsrmRoute(
        startLon,
        startLat,
        endLon,
        endLat
    ) {
        const coordinates = [
            [startLon, startLat],
            [endLon, endLat]
        ]
            .map(([longitude, latitude]) => (
                `${longitude},${latitude}`
            ))
            .join(';');

        const params = new URLSearchParams({
            overview: 'simplified',
            geometries: 'geojson',
            alternatives: 'false',
            steps: 'false'
        });

        const url =
            `https://router.project-osrm.org/route/v1/driving/` +
            `${coordinates}?${params.toString()}`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(
                'Impossibile tracciare il percorso stradale'
            );
        }

        const data = await response.json();

        if (
            !data ||
            data.code !== 'Ok' ||
            !Array.isArray(data.routes) ||
            data.routes.length === 0
        ) {
            throw new Error(
                'Nessuna rotta stradale trovata'
            );
        }

        return data.routes[0];
    },

    async inviaSegnalazione(data, file = null) {
        const sessionId = this.getSessionId();

        const headers = {
            'X-Session-Id': sessionId
        };

        let body;

        if (file instanceof File) {
            const formData = new FormData();

            formData.append(
                'distributore_id',
                String(data.distributore_id)
            );

            formData.append(
                'tipo_segnalazione',
                String(data.tipo_segnalazione)
            );

            formData.append(
                'dettagli',
                JSON.stringify(data.dettagli || {})
            );

            if (
                data.lat_utente !== null &&
                data.lat_utente !== undefined
            ) {
                formData.append(
                    'lat_utente',
                    String(data.lat_utente)
                );
            }

            if (
                data.lon_utente !== null &&
                data.lon_utente !== undefined
            ) {
                formData.append(
                    'lon_utente',
                    String(data.lon_utente)
                );
            }

            formData.append('foto', file);

            body = formData;
        } else {
            headers['Content-Type'] = 'application/json';

            body = JSON.stringify(data);
        }

        const response = await fetch(
            `${this.baseUrl}/api/segnalazioni`,
            {
                method: 'POST',
                headers,
                body
            }
        );

        if (!response.ok) {
            let errorMessage =
                `Errore invio segnalazione: ${response.status}`;

            try {
                const errorBody = await response.json();

                if (
                    errorBody &&
                    typeof errorBody.errore === 'string'
                ) {
                    errorMessage = errorBody.errore;
                }
            } catch {
                // Mantiene il messaggio HTTP predefinito.
            }

            throw new Error(errorMessage);
        }

        return response.json();
    },

    async inviaFeedback(messaggio, email = null) {
        const sessionId = this.getSessionId();
        const response = await fetch(`${this.baseUrl}/api/segnalazioni/feedback`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Session-Id': sessionId
            },
            body: JSON.stringify({
                messaggio,
                email,
                app_version: '1.0.0'
            })
        });

        if (!response.ok) {
            let errorMessage = `Errore invio feedback: ${response.status}`;
            try {
                const errBody = await response.json();
                if (errBody && errBody.errore) errorMessage = errBody.errore;
            } catch {}
            throw new Error(errorMessage);
        }

        return response.json();
    },

    async getColonnineVicine(lat, lon, raggio = 10000, filters = {}) {
        const params = new URLSearchParams({
            lat: String(lat),
            lon: String(lon),
            raggio: String(raggio)
        });
        if (filters.soloAperti) params.append('solo_aperti', 'true');
        if (filters.minKw) params.append('min_kw', String(filters.minKw));
        if (filters.q) params.append('q', String(filters.q));

        const url = `${this.baseUrl}/api/colonnine/vicine?${params.toString()}`;

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            const cachedOffline = await OfflineCache.getNearbyChargers(lat, lon, raggio, filters);
            if (cachedOffline.colonnine.length > 0) return cachedOffline;
        }

        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 75000) : null;

        try {
            const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
            if (!response.ok) throw new Error(`Errore API colonnine: ${response.status}`);
            const data = await response.json();
            if (Array.isArray(data?.colonnine)) {
                OfflineCache.saveChargers(data.colonnine);
            }
            return data;
        } catch (err) {
            const cached = await OfflineCache.getNearbyChargers(lat, lon, raggio, filters);
            if (cached.colonnine.length > 0) return cached;
            throw err;
        } finally {
            if (timeoutId !== null) clearTimeout(timeoutId);
        }
    },

    async getColonnina(id) {
        try {
            const response = await fetch(`${this.baseUrl}/api/colonnine/${id}`);
            if (!response.ok) throw new Error(`Errore API colonnine: ${response.status}`);
            const data = await response.json();
            if (data && data.id) {
                OfflineCache.saveChargers([data]);
            }
            return data;
        } catch (err) {
            const cached = await OfflineCache.getChargerById(id);
            if (cached) return cached;
            throw err;
        }
    },

    async getColonnineSuPercorso(geojson, preferenza = 'tutte', autonomiaKm = 250, includiChiusi = false, minKw = null) {
        const payload = {
            geojson,
            preferenza,
            autonomia_km: autonomiaKm,
            buffer_m: 2500,
            includi_chiusi: includiChiusi,
            min_kw: minKw
        };

        const response = await fetch(`${this.baseUrl}/api/colonnine/percorso`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            let errorMessage = `Errore ricerca colonnine su percorso: ${response.status}`;
            try {
                const errBody = await response.json();
                if (errBody && typeof errBody.errore === 'string') errorMessage = errBody.errore;
            } catch {}
            throw new Error(errorMessage);
        }

        return response.json();
    },

    async inviaSegnalazioneColonnina(data, file = null) {
        const sessionId = this.getSessionId();
        const headers = { 'X-Session-Id': sessionId };
        let body;

        if (file instanceof File) {
            const formData = new FormData();
            formData.append('colonnina_id', String(data.colonnina_id));
            formData.append('tipo_segnalazione', String(data.tipo_segnalazione));
            formData.append('dettagli', JSON.stringify(data.dettagli || {}));
            if (data.lat_utente !== null && data.lat_utente !== undefined) {
                formData.append('lat_utente', String(data.lat_utente));
            }
            if (data.lon_utente !== null && data.lon_utente !== undefined) {
                formData.append('lon_utente', String(data.lon_utente));
            }
            formData.append('foto', file);
            body = formData;
        } else {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(data);
        }

        const response = await fetch(`${this.baseUrl}/api/colonnine/segnalazioni`, {
            method: 'POST',
            headers,
            body
        });

        if (!response.ok) {
            let errorMessage = `Errore invio segnalazione colonnina: ${response.status}`;
            try {
                const errBody = await response.json();
                if (errBody && typeof errBody.errore === 'string') errorMessage = errBody.errore;
            } catch {}
            throw new Error(errorMessage);
        }

        return response.json();
    },

    getSessionId() {
        const storageKey = 'fuelmap_session';

        let sessionId = localStorage.getItem(storageKey);

        if (
            typeof sessionId !== 'string' ||
            sessionId.length === 0
        ) {
            sessionId = crypto.randomUUID();
            localStorage.setItem(storageKey, sessionId);
        }

        return sessionId;
    }
};

function formatReverseAddress(data, lat, lon) {
    const fallback = `${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}`;
    const addr = data && typeof data === 'object' ? (data.address || {}) : {};
    const street =
        addr.road ||
        addr.pedestrian ||
        addr.footway ||
        addr.square ||
        addr.hamlet ||
        addr.suburb ||
        '';
    const house = addr.house_number ? ` ${addr.house_number}` : '';
    const city =
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.county ||
        '';

    if (street && city) return `${street}${house}, ${city}`;
    if (city) return city;
    if (data && typeof data.name === 'string' && data.name.trim()) return data.name.trim();
    return fallback;
}

const NavigationHelper = {
    isValidPoint(point) {
        if (!point) return false;
        const lat = Number(point.lat);
        const lon = Number(point.lon);
        return Number.isFinite(lat) && Number.isFinite(lon);
    },

    collectRouteWaypoints(station, pitStops = [], routeMode = 'all_stops') {
        const isAllStops = routeMode === 'all_stops' && Array.isArray(pitStops) && pitStops.length > 0;
        if (!isAllStops) {
            return this.isValidPoint(station) ? [station] : [];
        }

        const ordered = pitStops
            .filter((p) => this.isValidPoint(p))
            .slice()
            .sort((a, b) => Number(a.progressioneKm ?? a.pitStopNumber ?? 0) - Number(b.progressioneKm ?? b.pitStopNumber ?? 0));

        const seen = new Set();
        const deduped = [];
        for (const p of ordered) {
            const key = `${Number(p.lat).toFixed(5)},${Number(p.lon).toFixed(5)}`;
            if (seen.has(key)) continue;
            seen.add(key);
            deduped.push(p);
            if (deduped.length >= 9) break;
        }

        if (deduped.length === 0 && this.isValidPoint(station)) {
            return [station];
        }
        return deduped;
    },

    buildNavigationUrl(provider, { station, routeStart = null, routeDest = null, pitStops = [], isRouteMode = false, routeMode = 'all_stops' } = {}) {
        if (!this.isValidPoint(station)) return '#';

        const lat = Number(station.lat);
        const lon = Number(station.lon);
        const label = String(station.nome || station.operatore || station.bandiera || 'Destinazione').trim();
        const normalizedProvider = ['google_maps', 'waze', 'geo', 'apple_maps'].includes(provider)
            ? provider
            : 'google_maps';

        if (normalizedProvider === 'waze') {
            return `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;
        }

        if (normalizedProvider === 'apple_maps') {
            return `https://maps.apple.com/?daddr=${lat},${lon}&dirflg=d`;
        }

        if (normalizedProvider === 'geo') {
            return `geo:${lat},${lon}?q=${lat},${lon}(${encodeURIComponent(label)})`;
        }

        if (isRouteMode && this.isValidPoint(routeStart) && this.isValidPoint(routeDest)) {
            const params = new URLSearchParams({
                api: '1',
                origin: `${Number(routeStart.lat)},${Number(routeStart.lon)}`,
                destination: `${Number(routeDest.lat)},${Number(routeDest.lon)}`,
                travelmode: 'driving'
            });
            const waypoints = this.collectRouteWaypoints(station, pitStops, routeMode);
            if (waypoints.length > 0) {
                params.set('waypoints', waypoints.map((w) => `${Number(w.lat)},${Number(w.lon)}`).join('|'));
            }
            return `https://www.google.com/maps/dir/?${params.toString()}`;
        }

        return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=driving`;
    }
};

if (typeof window !== 'undefined') {
    window.API = API;
    window.NavigationHelper = NavigationHelper;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        API,
        OfflineCache,
        NavigationHelper,
        formatReverseAddress,
        normalizeSuggestionLabel,
        uniqueSearchSuggestions
    };
}
