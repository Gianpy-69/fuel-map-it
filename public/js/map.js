// ============================================
// Mappa Leaflet – gestione marker e interazioni
// ============================================

const FuelMap = {
    map: null,
    markers: [],
    pitStopMarkers: [],
    clusterGroup: null,
    userMarker: null,
    userAccuracyCircle: null,
    userLat: null,
    userLon: null,
    
    streetLayer: null,
    streetLayerStyle: null,
    satelliteLayer: null,
    satelliteLabelsLayer: null,

    isSatellite: false,
    isDarkMode: false,
    isPickingPoint: false,
    pickCallback: null,
    pickMapClickHandler: null,

    init() {
        // Mappa stradale vettoriale OpenFreeMap (dati OSM, resa con MapLibre).
        this.streetLayerStyle = this.isDarkMode
            ? 'https://tiles.openfreemap.org/styles/dark'
            : 'https://tiles.openfreemap.org/styles/liberty';
        this.streetLayer = L.maplibreGL({
            style: this.streetLayerStyle,
            maxZoom: 19,
            attributionControl: false
        });

        // Layer Satellite Esri World Imagery
        this.satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: '© Esri',
            maxZoom: 19
        });

        // Etichette strade per il satellite
        this.satelliteLabelsLayer = L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
            maxZoom: 19
        });

        this.map = L.map('map', {
            zoomControl: false,
            attributionControl: true,
            maxZoom: 19,
            layers: [this.streetLayer]
        }).setView([41.9028, 12.4964], 13);

        this.map.attributionControl.addAttribution(
            '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a> · Dati da <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
        );

        L.control.zoom({ position: 'bottomright' }).addTo(this.map);

        // Inizializzazione Gruppo Cluster ad alte prestazioni
        if (typeof L.markerClusterGroup === 'function') {
            this.clusterGroup = L.markerClusterGroup({
                maxClusterRadius: 40,
                showCoverageOnHover: false,
                spiderfyOnMaxZoom: true,
                animate: true,
                iconCreateFunction: (cluster) => {
                    const count = cluster.getChildCount();
                    let sizeClass = 'cluster-sm';
                    if (count >= 15) sizeClass = 'cluster-md';
                    if (count >= 40) sizeClass = 'cluster-lg';
                    return L.divIcon({
                        html: `<div class="fuel-cluster-icon ${sizeClass}"><span>${count}</span></div>`,
                        className: '',
                        iconSize: [38, 38],
                        iconAnchor: [19, 19]
                    });
                }
            });
            this.map.addLayer(this.clusterGroup);
        }

        this.map.on('moveend', () => {
            if (window.App && typeof window.App.onMapMoved === 'function') {
                window.App.onMapMoved();
            }
        });
    },

    startPointPick(callback) {
        this.cancelPointPick();
        this.isPickingPoint = true;
        this.pickCallback = callback;

        const mapEl = document.getElementById('map');
        if (mapEl) mapEl.classList.add('map-picking-mode');

        if (this.map) {
            this.pickMapClickHandler = (e) => {
                if (e && e.latlng) {
                    this.completePointPick(e.latlng.lat, e.latlng.lng);
                }
            };
            this.map.on('click', this.pickMapClickHandler);
        }
    },

    completePointPick(lat, lon) {
        const cb = this.pickCallback;
        this.cancelPointPick();
        if (typeof cb === 'function') {
            cb(lat, lon);
        }
    },

    cancelPointPick() {
        this.isPickingPoint = false;
        this.pickCallback = null;
        if (this.map && this.pickMapClickHandler) {
            this.map.off('click', this.pickMapClickHandler);
        }
        this.pickMapClickHandler = null;
        const mapEl = document.getElementById('map');
        if (mapEl) mapEl.classList.remove('map-picking-mode');
    },

    getCenterAndRadius() {
        const center = this.map.getCenter();
        const bounds = this.map.getBounds();
        const radiusMeters = center.distanceTo(bounds.getNorthEast());
        const zoom = this.map.getZoom();

        return {
            lat: center.lat,
            lon: center.lng,
            radius: Math.min(Math.round(radiusMeters), 30000),
            zoom
        };
    },

    createMarkerIcon(d, isCheapest = false, fuelFilter = null) {
        const isEv = d.tipo === 'ev' || fuelFilter === 'elettrico';
        let priceText = '⛽';
        let tierClass = '';
        let width = d.autostradale ? 80 : 66;

        if (isEv) {
            const kw = Number.parseFloat(d.potenza_max_kw);
            priceText = Number.isFinite(kw) && kw > 0
                ? `⚡ ${kw >= 10 ? Math.round(kw) : kw.toFixed(1)} kW`
                : '⚡ EV';
            if (Number.isFinite(kw) && kw >= 150) {
                tierClass = 'pin-ev pin-ev-ultra';
            } else if (Number.isFinite(kw) && kw >= 50) {
                tierClass = 'pin-ev pin-ev-fast';
            } else {
                tierClass = 'pin-ev';
            }
            width = d.autostradale ? 90 : 76;
        } else {
            let price = null;
            if (fuelFilter && d[`prezzo_${fuelFilter}`]) {
                price = d[`prezzo_${fuelFilter}`];
            } else {
                price = d.prezzo_benzina || d.prezzo_diesel || d.prezzo_gpl || d.prezzo_metano;
            }

            priceText = (price && parseFloat(price) > 0)
                ? `${parseFloat(price).toFixed(3)} €`
                : '⛽';
        }

        const stato = d.stato || 'sconosciuto';
        const isPitStop = Boolean(d.isRecommendedPitStop);
        const cheapestBadge = isCheapest && !isEv
            ? '<div class="pin-crown">👑</div>'
            : '';
        const pitStopNumber = Number.parseInt(d.pitStopNumber, 10);
        const pitStopBadge = isPitStop
            ? `<div class="pin-crown pin-crown-pitstop" title="Sosta consigliata ${pitStopNumber || 1}">${pitStopNumber || '🎯'}</div>`
            : '';
        const crownHtml = `${cheapestBadge}${pitStopBadge}`;
        const highwayTag = d.autostradale ? '<span class="pin-highway-badge" title="Area di Servizio Autostradale">🛣️</span>' : '';
        const pitstopClass = isPitStop ? 'pin-pitstop-highlight' : '';

        return L.divIcon({
            className: 'custom-pin-wrap',
            html: `
                <div class="fuel-price-pin ${tierClass} ${isCheapest && !isEv ? 'pin-cheapest' : ''} ${pitstopClass} ${d.autostradale ? 'pin-highway' : ''} pin-status-${stato}">
                    ${crownHtml}
                    ${highwayTag}
                    <span class="pin-status-dot"></span>
                    <span class="pin-price-val">${priceText}</span>
                    <div class="pin-tail"></div>
                </div>
            `,
            iconSize: [width, 30],
            iconAnchor: [width / 2, 30],
            popupAnchor: [0, -32]
        });
    },

    renderDistributori(distributori, cheapestId = null, fuelFilter = null) {
        if (this.clusterGroup) {
            this.clusterGroup.clearLayers();
        } else {
            this.markers.forEach(m => this.map.removeLayer(m));
        }
        this.pitStopMarkers.forEach(marker => this.map.removeLayer(marker));
        this.pitStopMarkers = [];
        this.markers = [];
        const newMarkers = [];
        const routeStopMarkers = [];

        distributori.forEach(d => {
            const isCheapest = d.id === cheapestId;
            const icon = this.createMarkerIcon(d, isCheapest, fuelFilter);
            
            const marker = L.marker([d.lat, d.lon], { icon });

            marker.on('click', () => {
                if (this.isPickingPoint) {
                    this.completePointPick(d.lat, d.lon);
                    return;
                }
                App.openSheet(d, isCheapest);
            });

            marker.distributoreData = d;
            if (d.isRecommendedPitStop) {
                routeStopMarkers.push(marker);
            } else {
                newMarkers.push(marker);
            }
            this.markers.push(marker);
        });

        if (this.clusterGroup) {
            this.clusterGroup.addLayers(newMarkers);
            routeStopMarkers.forEach(marker => marker.addTo(this.map));
        } else {
            [...newMarkers, ...routeStopMarkers].forEach(m => m.addTo(this.map));
        }
        this.pitStopMarkers = routeStopMarkers;
    },

    setUserPosition(lat, lon) {
        this.userLat = lat;
        this.userLon = lon;

        if (this.userMarker) {
            this.map.removeLayer(this.userMarker);
        }
        if (this.userAccuracyCircle) {
            this.map.removeLayer(this.userAccuracyCircle);
        }

        this.userMarker = L.circleMarker([lat, lon], {
            radius: 8,
            fillColor: '#0066FF',
            fillOpacity: 1,
            color: 'white',
            weight: 3
        }).addTo(this.map);

        this.userAccuracyCircle = L.circle([lat, lon], {
            radius: 50,
            fillColor: '#0066FF',
            fillOpacity: 0.08,
            color: '#0066FF',
            weight: 1,
            opacity: 0.3
        }).addTo(this.map);
    },

    flyTo(lat, lon, zoom = 15) {
        this.map.flyTo([lat, lon], zoom, { duration: 1 });
    },

    updateStreetStyle() {
        const style = this.isDarkMode
            ? 'https://tiles.openfreemap.org/styles/dark'
            : 'https://tiles.openfreemap.org/styles/liberty';

        if (this.streetLayerStyle === style) return;
        this.streetLayerStyle = style;
        if (!this.streetLayer) return;

        this.streetLayer.options.style = style;
        if (this.map && this.map.hasLayer(this.streetLayer)) {
            const glMap = this.streetLayer.getMaplibreMap();
            if (glMap) glMap.setStyle(style);
        }
    },

    updateBaseLayer() {
        this.updateStreetStyle();

        if (this.isSatellite) {
            // Rimuovi mappa stradale
            if (this.map.hasLayer(this.streetLayer)) this.map.removeLayer(this.streetLayer);
            // Aggiungi satellite + etichette
            if (!this.map.hasLayer(this.satelliteLayer)) this.map.addLayer(this.satelliteLayer);
            if (!this.map.hasLayer(this.satelliteLabelsLayer)) this.map.addLayer(this.satelliteLabelsLayer);
        } else {
            // Rimuovi satellite + etichette
            if (this.map.hasLayer(this.satelliteLayer)) this.map.removeLayer(this.satelliteLayer);
            if (this.map.hasLayer(this.satelliteLabelsLayer)) this.map.removeLayer(this.satelliteLabelsLayer);
            // Ripristina mappa stradale
            if (!this.map.hasLayer(this.streetLayer)) this.map.addLayer(this.streetLayer);
        }

        setTimeout(() => this.map.invalidateSize(), 50);
    },

    toggleSatellite() {
        this.isSatellite = !this.isSatellite;
        this.updateBaseLayer();
        return this.isSatellite;
    },

    toggleDarkMode(forcedState) {
        if (typeof forcedState === 'boolean') {
            this.isDarkMode = forcedState;
        } else {
            this.isDarkMode = !this.isDarkMode;
        }
        this.updateBaseLayer();
        return this.isDarkMode;
    },

    // --- Disegna Tracciato Percorso Stradale & Zona Pit-Stop ---
    routeLayer: null,
    refuelZoneLayer: null,

    drawRoute(geojson) {
        this.clearRoute();

        this.routeLayer = L.geoJSON(geojson, {
            style: {
                color: '#0066FF',
                weight: 6,
                opacity: 0.85,
                lineJoin: 'round',
                lineCap: 'round'
            }
        }).addTo(this.map);

        try {
            const bounds = this.routeLayer.getBounds();
            if (bounds.isValid()) {
                this.map.fitBounds(bounds, { padding: [60, 60] });
            }
        } catch (e) {
            console.warn('Errore calcolo bounds rotta:', e);
        }
    },

    drawRefuelZones(coords, cumDist, windows = []) {
        this.clearRefuelZone();
        if (!Array.isArray(windows) || windows.length === 0) return;

        const routeZones = L.layerGroup();

        windows.forEach((window) => {
            const meterMin = window.startKm * 1000;
            const meterMax = window.endKm * 1000;
            const zoneCoords = [];

            for (let i = 0; i < coords.length; i++) {
                const meter = cumDist[i];
                if (meter >= meterMin && meter <= meterMax) {
                    zoneCoords.push([coords[i][1], coords[i][0]]);
                }
            }

            if (zoneCoords.length < 2) return;

            routeZones.addLayer(L.polyline(zoneCoords, {
                color: '#10B981',
                weight: 12,
                opacity: 0.45,
                lineCap: 'round',
                lineJoin: 'round'
            }));

            const mainLine = L.polyline(zoneCoords, {
                color: '#047857',
                weight: 5,
                opacity: 0.95,
                dashArray: '8, 6',
                lineCap: 'round',
                lineJoin: 'round'
            });
            mainLine.bindTooltip(`🎯 <b>Sosta ${window.number}</b><br>Tra km ${window.startKm.toFixed(0)} e ${window.endKm.toFixed(0)}`, {
                sticky: true,
                className: 'refuel-zone-tooltip'
            });
            routeZones.addLayer(mainLine);
        });

        if (routeZones.getLayers().length) {
            this.refuelZoneLayer = routeZones.addTo(this.map);
        }
    },

    clearRefuelZone() {
        if (this.refuelZoneLayer) {
            this.map.removeLayer(this.refuelZoneLayer);
            this.refuelZoneLayer = null;
        }
    },

    clearRoute() {
        if (this.routeLayer) {
            this.map.removeLayer(this.routeLayer);
            this.routeLayer = null;
        }
        this.clearRefuelZone();
    }
};
