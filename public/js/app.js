// ============================================
// App – logica principale
// ============================================

// Catalogo foto ad alta risoluzione per marchio
const BRAND_PHOTOS = {
    eni:      'https://investiuser.blob.core.windows.net/public/img/art/xl/21102020110644shutterstock670845049-scaled.jpg',
    q8:       'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQwfPBrpssr0Mk517lbr0XU_Mu7_Wv7JU5IMaP45XHVgg&s=10',
    ip:       'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTC9ZQ--ZwvpHSMltJ2fE3JIbpIyQkW9oGJmSVcoZzxxg&s=10',
    tamoil:   'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQZNpoLK6WrO8Uz_RVt-Jx4Rsu-Bxo2XHvNlxTZ_-1bog&s=10',
    esso:     'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSyJH914sDK3Onv5cduWkU5YyqcZKuK97wOxh1xYE0gpQ&s',
    total:    'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSxoAX-X-xqTxbB9aYXmhlfAa5iS26w3tXx65JTR_relA&s=10',
    shell:    'https://www.shell.it/business-customers/shell-fuel-card/helpful-tools/station-locator-and-route-planner/_jcr_content/root/metadata.shellimg.jpeg/1680883986015/shell-station-sunset.jpeg',
    default:  '/station-default.svg'
};

function getBrandPhoto(bandiera) {
    if (!bandiera) return BRAND_PHOTOS.default;
    const b = bandiera.toLowerCase();
    for (const key of Object.keys(BRAND_PHOTOS)) {
        if (b.includes(key)) return BRAND_PHOTOS[key];
    }
    return BRAND_PHOTOS.default;
}

function getLocationSuggestionIcon(kind) {
    if (kind === 'Città') {
        return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V7l8-4 8 4v14M2 21h20M8 10h1m6 0h1M8 14h1m6 0h1M10 21v-4h4v4"/></svg>';
    }
    if (kind === 'Via') {
        return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 3-4 18m12-18 4 18M12 3v3m0 4v4m0 4v3"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
}

// ============================================
// Controller Dynamic Island (Apple Live Activity)
// ============================================
const DynamicIsland = {
    el: null,
    timer: null,
    currentAction: null,

    init() {
        this.el = document.getElementById('dynamicIsland');
        if (!this.el) return;
        this.el.addEventListener('click', () => {
            if (typeof this.currentAction === 'function') {
                this.currentAction();
            }
        });
    },

    show({ icon = '⛽', title, subtitle = '', badge = '', dot = true, duration = 4000, onClick = null, type = 'normal' }) {
        if (!this.el) return;
        clearTimeout(this.timer);

        const iconEl = document.getElementById('islandIcon');
        const dotEl = document.getElementById('islandPulseDot');
        const titleEl = document.getElementById('islandTitle');
        const subEl = document.getElementById('islandSubtitle');
        const badgeEl = document.getElementById('islandBadge');

        if (iconEl) iconEl.textContent = icon;
        if (titleEl) titleEl.textContent = title;
        if (subEl) {
            subEl.textContent = subtitle;
            subEl.classList.toggle('hidden', !subtitle);
        }
        if (badgeEl) {
            badgeEl.textContent = badge;
            badgeEl.classList.toggle('hidden', !badge);
        }
        if (dotEl) dotEl.style.display = dot ? '' : 'none';

        this.currentAction = onClick;

        this.el.className = 'dynamic-island';
        if (type) this.el.classList.add(`island-${type}`);
        this.el.classList.add('island-active');

        if (duration > 0) {
            this.timer = setTimeout(() => this.hide(), duration);
        }
    },

    showDeal(station, distText, isCheapest = false) {
        const carb = App.activeFilters.carburante || 'benzina';
        const price = station[`prezzo_${carb}`] || station.prezzo_benzina || station.prezzo_diesel;
        const priceFormatted = price ? `€ ${parseFloat(price).toFixed(3)}` : 'OFFERTA';
        const brand = station.bandiera || station.nome || 'Distributore';

        this.show({
            icon: isCheapest ? '👑' : '⛽',
            title: brand,
            subtitle: `${isCheapest ? 'Miglior Prezzo' : 'Prezzo Top'} • ${distText}`,
            badge: priceFormatted,
            type: isCheapest ? 'cheapest' : 'deal',
            duration: 8500,
            onClick: () => {
                App.openStationById(station.id);
            }
        });
    },

    showPitStop(station, kmProgress, totalStops = 1) {
        const stopNumber = station.pitStopNumber || 1;
        const isEv = station.tipo === 'ev';
        const evPower = Number(station.potenza_max_kw);
        const badgeText = isEv
            ? (Number.isFinite(evPower) && evPower > 0 ? `⚡ ${Math.round(evPower)} kW` : 'EV')
            : (station.prezzo_benzina ? `€ ${parseFloat(station.prezzo_benzina).toFixed(3)}` : 'TAPPA');

        this.show({
            icon: isEv ? '⚡' : '🎯',
            title: totalStops
                ? `Sosta ${stopNumber}/${totalStops} • km ${Math.round(kmProgress)}`
                : `Prima sosta • km ${Math.round(kmProgress)}`,
            subtitle: isEv
                ? (station.operatore || station.nome || 'Ricarica EV')
                : (station.bandiera || station.nome || 'Rifornimento sicuro'),
            badge: badgeText,
            type: 'pitstop',
            duration: 9000,
            onClick: () => {
                App.openStationById(station.id, isEv ? 'ev' : 'fuel');
            }
        });
    },

    showStatus(text, icon = '📍', duration = 3000) {
        this.show({
            icon,
            title: text,
            subtitle: '',
            badge: '',
            dot: false,
            duration,
            type: 'compact'
        });
    },

    hide() {
        if (!this.el) return;
        this.el.classList.remove('island-active');
        this.currentAction = null;
    }
};

const App = {
    currentDistributore: null,
    currentLat: 41.9028,
    currentLon: 12.4964,
    isRouteModeActive: false,
    currentRouteStart: null,
    currentRouteDest: null,
    currentPitStops: [],
    currentPitStopsCountKnown: true,
    isRadarActive: false,
    radarWatchId: null,
    lastGlobalNotificationTime: 0,
    currentDistributoriCache: [],
    favorites: [],
    activeFilters: {
        soloAperti: true,
        soloEconomico: false,
        carburante: null,
        mostraChiusi: false,
        q: ''
    },
    selectedPhotoFile: null,
    selectedTankLiters: 50,
    currentAveragePrice: null,
    averagePricesByFuel: {},
    cheapestStationId: null,
    currentReportState: {
        stato: null,
        benzina_esaurita: false,
        diesel_esaurito: false,
        coda: null
    },
    searchDebounceTimer: null,
    moveDebounceTimer: null,
    hasDeepLinkStation: false,

    syncFilterControls({ syncRouteFuel = false } = {}) {
        const fuel = this.activeFilters.carburante || 'tutte';
        const fuelLabels = {
            tutte: { text: 'Tutti', dot: '✨' },
            benzina: { text: 'Benzina', dot: '🟢' },
            diesel: { text: 'Diesel', dot: '⚫' },
            gpl: { text: 'GPL', dot: '💧' },
            metano: { text: 'Metano', dot: '💨' },
            elettrico: { text: 'Elettrico', dot: '⚡' }
        };
        const fuelConfig = fuelLabels[fuel] || fuelLabels.tutte;
        const fuelMenu = document.getElementById('fuelDropdownMenu');
        const routeFuelSelect = document.getElementById('routeCarbSelect');
        const fuelLabel = document.getElementById('lblActiveFuel');
        const fuelDot = document.getElementById('activeFuelDot');
        const fuelButton = document.getElementById('btnFuelDropdown');

        if (fuelLabel) fuelLabel.textContent = fuelConfig.text;
        if (fuelDot) fuelDot.textContent = fuelConfig.dot;
        fuelButton?.classList.toggle('active-fuel', fuel !== 'tutte');

        fuelMenu?.querySelectorAll('.dropdown-item').forEach((item) => {
            const isSelected = item.dataset.val === (fuel === 'tutte' ? '' : fuel);
            item.classList.toggle('active', isSelected);
            item.querySelector('.dropdown-check')?.classList.toggle('hidden', !isSelected);
        });

        if (
            routeFuelSelect &&
            (syncRouteFuel || this.activeFilters.carburante) &&
            [...routeFuelSelect.options].some((option) => option.value === fuel)
        ) {
            routeFuelSelect.value = fuel;
        }

        const isEv = fuel === 'elettrico';
        ['btnFilterCheapest', 'btnRouteCheapest'].forEach((id) => {
            const button = document.getElementById(id);
            if (button) {
                button.textContent = isEv ? '⚡ Solo Fast (≥50 kW)' : '👑 Più Economico';
            }
        });

        const syncToggle = (ids, isActive) => {
            ids.forEach((id) => {
                const button = document.getElementById(id);
                if (!button) return;
                button.classList.toggle('active', isActive);
                button.setAttribute('aria-pressed', String(isActive));
            });
        };

        syncToggle(
            ['btnFilterCheapest', 'btnRouteCheapest'],
            this.activeFilters.soloEconomico
        );
        syncToggle(
            ['btnFilterClosed', 'btnRouteClosed'],
            this.activeFilters.mostraChiusi
        );
    },

    getStationPriceInfo(d, preferredFuel = this.activeFilters.carburante) {
        if (!d) return { fuel: null, price: null };

        if (preferredFuel && ['benzina', 'diesel', 'gpl', 'metano'].includes(preferredFuel)) {
            const p = Number.parseFloat(d[`prezzo_${preferredFuel}`]);
            return {
                fuel: preferredFuel,
                price: Number.isFinite(p) && p > 0 ? p : null
            };
        }

        for (const fuelKey of ['benzina', 'diesel', 'gpl', 'metano']) {
            const p = Number.parseFloat(d[`prezzo_${fuelKey}`]);
            if (Number.isFinite(p) && p > 0) {
                return { fuel: fuelKey, price: p };
            }
        }

        return { fuel: null, price: null };
    },

    refreshNearbyStations() {
        if (!this.isRouteModeActive) {
            this.loadDistributori(this.currentLat, this.currentLon);
        }
    },

    init() {
        DynamicIsland.init();
        FuelMap.init();

        // Applica prima il filtro salvato, poi carica subito l'area iniziale.
        // La ricerca non deve aspettare che il browser risponda alla richiesta GPS.
        const savedFuel = localStorage.getItem('fuelmap_default_fuel');
        if (savedFuel && savedFuel !== 'tutti' && savedFuel !== 'tutte') {
            this.activeFilters.carburante = savedFuel;
        }

        const urlParams = new URLSearchParams(window.location.search);
        const deepLinkEvId = urlParams.get('ev');
        const deepLinkStationId = urlParams.get('station');
        this.hasDeepLinkStation = Boolean(deepLinkStationId || deepLinkEvId);

        if (deepLinkEvId) {
            this.activeFilters.carburante = 'elettrico';
        }

        if (!this.hasDeepLinkStation) {
            this.loadDefault();
        }
        this.bindEvents();
        this.syncFilterControls({ syncRouteFuel: true });
        this.locateUser({ flyToUser: !this.hasDeepLinkStation });
        this.initNotifications();
        this.loadFavorites();
        this.updateFavoritesBadge();
        this.initOnboarding();

        if (deepLinkEvId) {
            this.openStationById(deepLinkEvId, 'ev');
        } else if (deepLinkStationId) {
            this.openStationById(deepLinkStationId, 'fuel');
        }

        // Registrazione Service Worker per PWA (solo browser web, non su app nativa)
        if ('serviceWorker' in navigator && !window.Capacitor) {
            navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch((err) => {
                console.warn('Service Worker non registrato:', err);
            });
        }

        // Notifiche stato rete (Offline / Online)
        window.addEventListener('offline', () => {
            DynamicIsland.showStatus('Sei offline — uso dati in cache', '📡', 4000);
        });
        window.addEventListener('online', () => {
            DynamicIsland.showStatus('Connessione ripristinata', '🌐', 3000);
            if (this.currentLat && this.currentLon) {
                this.loadDistributori(this.currentLat, this.currentLon);
            }
        });
    },

    bindEvents() {
        this.syncFilterControls();

        // --- Pannello Mappa & Strumenti (Google Maps Layers Style) ---
        const btnTools = document.getElementById('btnTools');
        const toolsModal = document.getElementById('toolsModalCard');
        const btnCloseTools = document.getElementById('btnCloseTools');
        const btnToolFav = document.getElementById('btnToolFavorites');
        const chkRadar = document.getElementById('chkToolRadar');
        const chkSat = document.getElementById('chkToolSatellite');
        const chkTheme = document.getElementById('chkToolTheme');
        const lblFavCount = document.getElementById('lblToolsFavCount');

        const syncToolsState = () => {
            if (chkRadar) chkRadar.checked = this.isRadarActive;
            if (chkSat) chkSat.checked = FuelMap.isSatellite;
            if (chkTheme) chkTheme.checked = FuelMap.isDarkMode;
            if (lblFavCount) {
                const n = this.favorites.length;
                lblFavCount.textContent = `${n} stazion${n === 1 ? 'e salvata' : 'i salvate'}`;
            }
        };

        if (btnTools && toolsModal) {
            btnTools.addEventListener('click', () => {
                syncToolsState();
                toolsModal.classList.toggle('hidden');
            });

            if (btnCloseTools) {
                btnCloseTools.addEventListener('click', () => toolsModal.classList.add('hidden'));
            }

            if (btnToolFav) {
                btnToolFav.addEventListener('click', () => {
                    toolsModal.classList.add('hidden');
                    this.openFavoritesModal();
                });
            }

            if (chkRadar) {
                chkRadar.addEventListener('change', async () => {
                    await this.toggleRadarNotifications();
                    chkRadar.checked = this.isRadarActive;
                });
            }

            if (chkSat) {
                chkSat.addEventListener('change', () => {
                    FuelMap.toggleSatellite();
                });
            }

            if (chkTheme) {
                chkTheme.addEventListener('change', () => {
                    const isDark = FuelMap.toggleDarkMode();
                    document.body.classList.toggle('dark-theme', isDark);
                    localStorage.setItem('fuelmap_theme', isDark ? 'dark' : 'light');
                });
            }

            // Carburante Predefinito all'Avvio (Impostazioni)
            const selDefFuel = document.getElementById('selectDefaultFuel');
            if (selDefFuel) {
                const savedDefFuel = localStorage.getItem('fuelmap_default_fuel') || 'tutti';
                selDefFuel.value = savedDefFuel;
                selDefFuel.addEventListener('change', (e) => {
                    const fuel = e.target.value;
                    localStorage.setItem('fuelmap_default_fuel', fuel);
                    const normalizedFuel = (!fuel || fuel === 'tutti' || fuel === 'tutte') ? null : fuel;
                    this.activeFilters.carburante = normalizedFuel;
                    this.syncFilterControls({ syncRouteFuel: true });
                    this.refreshNearbyStations();
                    DynamicIsland.showStatus(`Predefinito: ${fuel.toUpperCase()}`, fuel === 'elettrico' ? '⚡' : '⛽', 2500);
                });
            }

            // Navigatore Predefinito (Impostazioni)
            const selDefNav = document.getElementById('selectDefaultNav');
            if (selDefNav) {
                const savedDefNav = localStorage.getItem('fuelmap_nav_app') || 'ask';
                selDefNav.value = [...selDefNav.options].some(o => o.value === savedDefNav) ? savedDefNav : 'ask';
                selDefNav.addEventListener('change', (e) => {
                    const navApp = e.target.value || 'ask';
                    localStorage.setItem('fuelmap_nav_app', navApp);
                    const navLabels = {
                        ask: 'Chiedi sempre',
                        google_maps: 'Google Maps',
                        waze: 'Waze',
                        geo: 'Altra app',
                        apple_maps: 'Apple Maps'
                    };
                    DynamicIsland.showStatus(`Navigatore: ${navLabels[navApp] || navApp}`, '🧭', 2500);
                });
            }

            // Bottone Naviga nel Bottom Sheet + Selettore App di Navigazione
            const btnNavigate = document.getElementById('btnNavigate');
            if (btnNavigate) {
                btnNavigate.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (!this.currentDistributore) return;
                    const savedNav = localStorage.getItem('fuelmap_nav_app') || 'ask';
                    if (savedNav === 'ask') {
                        this.openNavPicker();
                    } else {
                        this.launchNavigation(savedNav, { routeMode: 'all_stops' });
                    }
                });
            }

            const navPickerOverlay = document.getElementById('navPickerOverlay');
            const btnCloseNavPicker = document.getElementById('btnCloseNavPicker');
            if (navPickerOverlay) {
                navPickerOverlay.addEventListener('click', (e) => {
                    if (e.target === navPickerOverlay) {
                        this.closeNavPicker();
                    }
                });
                if (btnCloseNavPicker) {
                    btnCloseNavPicker.addEventListener('click', () => this.closeNavPicker());
                }
                navPickerOverlay.querySelectorAll('.nav-picker-btn').forEach((btn) => {
                    btn.addEventListener('click', () => {
                        const provider = btn.dataset.provider || 'google_maps';
                        const routeMode = btn.dataset.mode || 'single_stop';
                        const chkRemember = document.getElementById('chkRememberNavApp');
                        if (chkRemember && chkRemember.checked) {
                            localStorage.setItem('fuelmap_nav_app', provider);
                            if (selDefNav) selDefNav.value = provider;
                        }
                        this.closeNavPicker();
                        this.launchNavigation(provider, { routeMode });
                    });
                });
            }

            // Tasto Invia Feedback nel Pannello Strumenti
            const btnToolFeedback = document.getElementById('btnToolFeedback');
            const feedbackModal = document.getElementById('feedbackModalCard');
            const btnCloseFeedback = document.getElementById('btnCloseFeedback');
            const btnSubmitFeedback = document.getElementById('btnSubmitFeedback');
            const txtFeedbackMsg = document.getElementById('txtFeedbackMsg');
            const txtFeedbackEmail = document.getElementById('txtFeedbackEmail');

            if (btnToolFeedback && feedbackModal) {
                btnToolFeedback.addEventListener('click', () => {
                    toolsModal.classList.add('hidden');
                    feedbackModal.classList.remove('hidden');
                    if (txtFeedbackMsg) txtFeedbackMsg.focus();
                });
            }

            if (btnCloseFeedback && feedbackModal) {
                btnCloseFeedback.addEventListener('click', () => {
                    feedbackModal.classList.add('hidden');
                });
            }

            // Tasto Chi Siamo / About nel Pannello Strumenti
            const btnToolAbout = document.getElementById('btnToolAbout');
            const aboutModal = document.getElementById('aboutModalCard');
            const btnCloseAbout = document.getElementById('btnCloseAbout');

            if (btnToolAbout && aboutModal) {
                btnToolAbout.addEventListener('click', () => {
                    toolsModal.classList.add('hidden');
                    aboutModal.classList.remove('hidden');
                });
            }

            if (btnCloseAbout && aboutModal) {
                btnCloseAbout.addEventListener('click', () => {
                    aboutModal.classList.add('hidden');
                });
            }

            const btnReplayTutorial = document.getElementById('btnReplayTutorial');
            if (btnReplayTutorial && aboutModal) {
                btnReplayTutorial.addEventListener('click', () => {
                    aboutModal.classList.add('hidden');
                    this.openOnboarding(true);
                });
            }

            if (btnSubmitFeedback && txtFeedbackMsg) {
                btnSubmitFeedback.addEventListener('click', async () => {
                    const msg = txtFeedbackMsg.value.trim();
                    const email = txtFeedbackEmail ? txtFeedbackEmail.value.trim() : null;
                    if (msg.length < 3) {
                        this.showToast('⚠️ Scrivi almeno qualche parola nel messaggio');
                        return;
                    }

                    btnSubmitFeedback.disabled = true;
                    btnSubmitFeedback.textContent = 'Invio in corso...';

                    try {
                        await API.inviaFeedback(msg, email);
                        feedbackModal.classList.add('hidden');
                        txtFeedbackMsg.value = '';
                        if (txtFeedbackEmail) txtFeedbackEmail.value = '';
                        DynamicIsland.showStatus('Grazie per il tuo feedback! ❤️', '💬', 3500);
                        this.showToast('✅ Feedback inviato con successo!');
                    } catch (err) {
                        this.showToast(`❌ ${err.message}`);
                    } finally {
                        btnSubmitFeedback.disabled = false;
                        btnSubmitFeedback.innerHTML = '<span>Invia Messaggio</span>';
                    }
                });
            }

            // Auto-adattamento iniziale al tema salvato o all'orario
            this.initAutoTheme();
        }

        // Tasto Chiudi Modal Preferiti
        const btnCloseFav = document.getElementById('btnCloseFavorites');
        if (btnCloseFav) {
            btnCloseFav.addEventListener('click', () => {
                document.getElementById('favoritesModalCard').classList.add('hidden');
            });
        }

        // Tasto Salva/Rimuovi Preferito nel Bottom Sheet
        const btnFav = document.getElementById('btnFavoriteStation');
        if (btnFav) {
            btnFav.addEventListener('click', () => {
                this.toggleFavoriteCurrentStation();
            });
        }

        // Bottone localizzazione
        document.getElementById('btnLocate').addEventListener('click', () => {
            this.locateUser();
        });

        // Tasto Condividi (Web Share API)
        const btnShare = document.getElementById('btnShareStation');
        if (btnShare) {
            btnShare.addEventListener('click', () => {
                this.shareCurrentStation();
            });
        }

        // Selettore Litri Serbatoio per Calcolatore Risparmio
        document.querySelectorAll('.tank-pill').forEach(pill => {
            pill.addEventListener('click', () => {
                document.querySelectorAll('.tank-pill').forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                this.selectedTankLiters = parseInt(pill.dataset.litri, 10);
                this.updateSavingsBadge();
            });
        });

        // Bottone Cerca in quest'area
        const btnSearchArea = document.getElementById('btnSearchArea');
        if (btnSearchArea) {
            btnSearchArea.addEventListener('click', () => {
                btnSearchArea.classList.add('hidden');
                const { lat, lon, radius } = FuelMap.getCenterAndRadius();
                this.loadDistributori(lat, lon, radius);
            });
        }

        // Input Ricerca con Autocomplete Suggerimenti (Stile Google Maps)
        const searchInput = document.getElementById('searchInput');
        const btnClear = document.getElementById('btnClearSearch');
        const suggestionsWrap = document.getElementById('searchSuggestions');
        const searchBar = searchInput?.closest('.search-bar');

        if (searchInput && btnClear && suggestionsWrap) {
            let currentSuggestions = [];
            let activeSuggestionIndex = -1;
            let suggestionsRequestId = 0;
            let suggestionsController = null;

            const cancelPendingSuggestions = () => {
                clearTimeout(this.searchDebounceTimer);
                this.searchDebounceTimer = null;
                suggestionsRequestId++;

                if (suggestionsController) {
                    suggestionsController.abort();
                    suggestionsController = null;
                }

                return suggestionsRequestId;
            };

            const hideSuggestions = () => {
                suggestionsWrap.classList.add('hidden');
                searchBar?.classList.remove('has-suggestions');
                searchInput.setAttribute('aria-expanded', 'false');
                searchInput.removeAttribute('aria-activedescendant');
                currentSuggestions = [];
                activeSuggestionIndex = -1;
                suggestionsWrap.innerHTML = '';
            };

            const showSuggestions = () => {
                suggestionsWrap.classList.remove('hidden');
                searchBar?.classList.add('has-suggestions');
                searchInput.setAttribute('aria-expanded', 'true');
            };

            const renderEmptyState = (message, icon = '⌕') => {
                suggestionsWrap.innerHTML = `
                    <div class="suggestion-state" role="status" aria-live="polite">
                        <span class="suggestion-state-icon" aria-hidden="true">${icon}</span>
                        <span>${this.escapeHtml(message)}</span>
                    </div>
                `;
                showSuggestions();
            };

            const renderSuggestions = () => {
                suggestionsWrap.innerHTML = currentSuggestions.map((item, index) => `
                    <div id="search-suggestion-${index}" class="suggestion-item" role="option" aria-selected="false" data-index="${index}">
                        <span class="suggestion-icon">${getLocationSuggestionIcon(item.kind)}</span>
                        <span class="suggestion-content">
                            <span class="suggestion-title">${this.escapeHtml(item.title)}</span>
                            <span class="suggestion-subtitle">${this.escapeHtml(item.subtitle)}</span>
                        </span>
                    </div>
                `).join('');
                showSuggestions();
            };

            const setActiveSuggestion = (index) => {
                if (!currentSuggestions.length) return;

                activeSuggestionIndex = index;
                suggestionsWrap.querySelectorAll('.suggestion-item').forEach((element, itemIndex) => {
                    const isActive = itemIndex === activeSuggestionIndex;
                    element.classList.toggle('active', isActive);
                    element.setAttribute('aria-selected', String(isActive));
                });

                searchInput.setAttribute('aria-activedescendant', `search-suggestion-${activeSuggestionIndex}`);
                suggestionsWrap.querySelector('.suggestion-item.active')?.scrollIntoView({ block: 'nearest' });
            };

            const selectSuggestion = (item) => {
                cancelPendingSuggestions();
                hideSuggestions();
                const fullText = item.title + (item.subtitle ? `, ${item.subtitle}` : '');
                searchInput.value = fullText;
                btnClear.classList.remove('hidden');

                this.currentLat = item.lat;
                this.currentLon = item.lon;
                this.activeFilters.q = '';

                FuelMap.flyTo(item.lat, item.lon, item.icon === '🏙️' ? 13 : 15);
                this.loadDistributori(item.lat, item.lon);
                DynamicIsland.showStatus(`Arrivato a ${item.title}`, '📍', 3000);
            };

            suggestionsWrap.addEventListener('click', (event) => {
                const row = event.target.closest('.suggestion-item');
                if (!row) return;

                const index = Number.parseInt(row.dataset.index, 10);
                if (currentSuggestions[index]) {
                    selectSuggestion(currentSuggestions[index]);
                }
            });

            searchInput.addEventListener('input', (e) => {
                const val = e.target.value.trim();
                btnClear.classList.toggle('hidden', val.length === 0);
                this.activeFilters.q = '';
                const requestId = cancelPendingSuggestions();
                currentSuggestions = [];
                activeSuggestionIndex = -1;
                searchInput.removeAttribute('aria-activedescendant');

                if (val.length < 2) {
                    hideSuggestions();
                    if (!val) this.loadDistributori(this.currentLat, this.currentLon);
                    return;
                }

                renderEmptyState('Cerco luoghi…', '');

                // Debounce e annulla le richieste precedenti per non mostrare risultati fuori ordine.
                this.searchDebounceTimer = setTimeout(async () => {
                    const controller = typeof AbortController === 'function'
                        ? new AbortController()
                        : null;
                    suggestionsController = controller;

                    try {
                        const suggestions = await API.getSearchSuggestions(val, {
                            signal: controller?.signal
                        });
                        if (requestId !== suggestionsRequestId || val !== searchInput.value.trim()) return;

                        currentSuggestions = suggestions;

                        if (!suggestions || suggestions.length === 0) {
                            renderEmptyState('Nessun risultato. Premi Invio per cercare comunque.');
                            return;
                        }

                        renderSuggestions();
                    } catch (err) {
                        if (err?.name === 'AbortError' || requestId !== suggestionsRequestId) return;
                        console.warn('Errore recupero suggerimenti:', err);
                        renderEmptyState('Suggerimenti non disponibili. Premi Invio per cercare.');
                    } finally {
                        if (suggestionsController === controller) suggestionsController = null;
                    }
                }, 300);
            });

            // Invio su input ricerca (Enter)
            searchInput.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown' && currentSuggestions.length) {
                    e.preventDefault();
                    const nextIndex = activeSuggestionIndex < 0
                        ? 0
                        : (activeSuggestionIndex + 1) % currentSuggestions.length;
                    setActiveSuggestion(nextIndex);
                    return;
                }

                if (e.key === 'ArrowUp' && currentSuggestions.length) {
                    e.preventDefault();
                    const previousIndex = activeSuggestionIndex < 0
                        ? currentSuggestions.length - 1
                        : (activeSuggestionIndex - 1 + currentSuggestions.length) % currentSuggestions.length;
                    setActiveSuggestion(previousIndex);
                    return;
                }

                if (e.key === 'Escape') {
                    cancelPendingSuggestions();
                    hideSuggestions();
                    return;
                }

                if (e.key === 'Enter') {
                    e.preventDefault();
                    const selectedSuggestion = currentSuggestions[activeSuggestionIndex] || currentSuggestions[0];
                    if (selectedSuggestion) {
                        selectSuggestion(selectedSuggestion);
                    } else if (searchInput.value.trim().length > 0) {
                        const submittedQuery = searchInput.value.trim();
                        cancelPendingSuggestions();
                        hideSuggestions();
                        API.geocode(submittedQuery).then(loc => {
                            if (searchInput.value.trim() !== submittedQuery) return;
                            this.currentLat = loc.lat;
                            this.currentLon = loc.lon;
                            FuelMap.flyTo(loc.lat, loc.lon, 14);
                            this.loadDistributori(loc.lat, loc.lon);
                            DynamicIsland.showStatus(`Arrivato a ${loc.nome}`, '📍', 3000);
                        }).catch(() => {
                            if (searchInput.value.trim() !== submittedQuery) return;
                            this.activeFilters.q = searchInput.value.trim();
                            this.loadDistributori(this.currentLat, this.currentLon);
                        });
                    }
                }
            });

            // Chiudi suggerimenti cliccando altrove
            document.addEventListener('click', (e) => {
                if (!e.target.closest('.search-bar')) {
                    cancelPendingSuggestions();
                    hideSuggestions();
                }
            });

            btnClear.addEventListener('click', () => {
                cancelPendingSuggestions();
                searchInput.value = '';
                btnClear.classList.add('hidden');
                hideSuggestions();
                this.activeFilters.q = '';
                this.loadDistributori(this.currentLat, this.currentLon);
            });
        }

        // 1. Custom Dropdown Carburanti Flottante (Stile Fintech / Google Maps)
        const fuelWrap = document.getElementById('fuelDropdownWrap');
        const btnFuelDrop = document.getElementById('btnFuelDropdown');
        const menuFuelDrop = document.getElementById('fuelDropdownMenu');

        if (btnFuelDrop && menuFuelDrop) {
            btnFuelDrop.addEventListener('click', (e) => {
                e.stopPropagation();
                const isHidden = menuFuelDrop.classList.contains('hidden');
                menuFuelDrop.classList.toggle('hidden', !isHidden);
                if (fuelWrap) fuelWrap.classList.toggle('open', isHidden);
            });

            // Selezione carburante dal menu
            menuFuelDrop.querySelectorAll('.dropdown-item').forEach(item => {
                item.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const val = item.dataset.val;
                    this.activeFilters.carburante = val || null;
                    this.syncFilterControls({ syncRouteFuel: true });

                    // Chiudi il menù
                    menuFuelDrop.classList.add('hidden');
                    if (fuelWrap) fuelWrap.classList.remove('open');

                    // Ricarica la mappa con il nuovo filtro
                    this.refreshNearbyStations();
                });
            });

            // Chiudi al click ovunque all'esterno
            document.addEventListener('click', (e) => {
                if (!e.target.closest('#fuelDropdownWrap')) {
                    menuFuelDrop.classList.add('hidden');
                    if (fuelWrap) fuelWrap.classList.remove('open');
                }
            });
        }

        // 2. Tasto Toggle Più Economico
        const btnCheapest = document.getElementById('btnFilterCheapest');
        if (btnCheapest) {
            btnCheapest.addEventListener('click', () => {
                this.activeFilters.soloEconomico = !this.activeFilters.soloEconomico;
                this.syncFilterControls();
                this.refreshNearbyStations();
            });
        }

        // 3. Tasto Toggle Mostra Chiusi
        const btnClosed = document.getElementById('btnFilterClosed');
        if (btnClosed) {
            btnClosed.addEventListener('click', () => {
                this.activeFilters.mostraChiusi = !this.activeFilters.mostraChiusi;
                this.activeFilters.soloAperti = !this.activeFilters.mostraChiusi;
                this.syncFilterControls();
                this.refreshNearbyStations();
            });
        }

        // Overlay e tasto X chiudono il bottom sheet
        const sheetOverlay = document.getElementById('sheetOverlay');
        if (sheetOverlay) {
            sheetOverlay.addEventListener('click', () => {
                this.closeSheet();
            });
        }
        const btnCloseSheet = document.getElementById('btnCloseSheet');
        if (btnCloseSheet) {
            btnCloseSheet.addEventListener('click', () => {
                this.closeSheet();
            });
        }

        // Gestione allegato foto
        const btnPhoto = document.getElementById('btnTriggerPhoto');
        const inputPhoto = document.getElementById('inputPhoto');
        const previewWrap = document.getElementById('photoPreviewWrap');
        const imgPreview = document.getElementById('imgPreviewUpload');
        const btnRemovePhoto = document.getElementById('btnRemovePhoto');

        if (btnPhoto && inputPhoto) {
            btnPhoto.addEventListener('click', () => inputPhoto.click());

            inputPhoto.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    this.selectedPhotoFile = file;
                    const reader = new FileReader();
                    reader.onload = (re) => {
                        imgPreview.src = re.target.result;
                        previewWrap.classList.remove('hidden');
                        btnPhoto.classList.add('hidden');
                    };
                    reader.readAsDataURL(file);
                }
                this.updateSubmitButtonState();
            });

            btnRemovePhoto.addEventListener('click', () => {
                this.selectedPhotoFile = null;
                inputPhoto.value = '';
                previewWrap.classList.add('hidden');
                btnPhoto.classList.remove('hidden');
                this.updateSubmitButtonState();
            });
        }

        // Gestione Segmented Control (Aperto / Chiuso)
        document.querySelectorAll('.segment-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const val = btn.dataset.val;
                const isSelected = btn.classList.contains('selected');

                document.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('selected'));

                if (!isSelected) {
                    btn.classList.add('selected');
                    this.currentReportState.stato = val;
                } else {
                    this.currentReportState.stato = null;
                }
                this.updateSubmitButtonState();
            });
        });

        // Gestione Tag Chips (Pompe a secco & Coda)
        document.querySelectorAll('.tag-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const group = chip.dataset.group;
                const val = chip.dataset.val;
                const isSelected = chip.classList.contains('selected');

                if (group === 'pompa') {
                    chip.classList.toggle('selected', !isSelected);
                    if (val === 'benzina') this.currentReportState.benzina_esaurita = !isSelected;
                    if (val === 'diesel') this.currentReportState.diesel_esaurito = !isSelected;
                } else if (group === 'coda') {
                    document.querySelectorAll('.tag-chip[data-group="coda"]').forEach(c => c.classList.remove('selected'));
                    if (!isSelected) {
                        chip.classList.add('selected');
                        this.currentReportState.coda = parseInt(val, 10);
                    } else {
                        this.currentReportState.coda = null;
                    }
                }
                this.updateSubmitButtonState();
            });
        });

        // Pulsante Invia Segnalazione
        const btnSubmitReport = document.getElementById('btnSubmitReport');
        if (btnSubmitReport) {
            btnSubmitReport.addEventListener('click', () => {
                this.submitFullReport();
            });
        }

        // ============================================
        // Gestione Ricerca Lungo il Percorso (A ➔ B)
        // ============================================
        const btnOpenRoute = document.getElementById('btnOpenRoute');
        const routeModal = document.getElementById('routeModalCard');
        const btnCloseRoute = document.getElementById('btnCloseRoute');
        const btnCalcRoute = document.getElementById('btnCalcRoute');
        const btnClearRoute = document.getElementById('btnClearRoute');
        const startInput = document.getElementById('routeStartInput');
        const destInput = document.getElementById('routeDestInput');
        const routeFuelSelect = document.getElementById('routeCarbSelect');
        const btnRouteCheapest = document.getElementById('btnRouteCheapest');
        const btnRouteClosed = document.getElementById('btnRouteClosed');

        if (btnOpenRoute && routeModal) {
            routeFuelSelect?.addEventListener('change', () => {
                this.activeFilters.carburante = routeFuelSelect.value === 'tutte'
                    ? null
                    : routeFuelSelect.value;
                this.syncFilterControls({ syncRouteFuel: true });
            });

            btnRouteCheapest?.addEventListener('click', () => {
                this.activeFilters.soloEconomico = !this.activeFilters.soloEconomico;
                this.syncFilterControls();
            });

            btnRouteClosed?.addEventListener('click', () => {
                this.activeFilters.mostraChiusi = !this.activeFilters.mostraChiusi;
                this.activeFilters.soloAperti = !this.activeFilters.mostraChiusi;
                this.syncFilterControls();
            });

            const setupRouteAutocomplete = (input, suggestionsWrap) => {
                if (!input || !suggestionsWrap) {
                    return { hide: () => {}, clearSelection: () => {} };
                }

                const searchWrap = input.closest('.route-search-wrap');
                let currentSuggestions = [];
                let activeSuggestionIndex = -1;
                let suggestionsRequestId = 0;
                let debounceTimer = null;
                let suggestionsController = null;

                const clearSelection = () => {
                    delete input.dataset.selectedLocationValue;
                    delete input.dataset.selectedLocationTitle;
                    delete input.dataset.selectedLocationLat;
                    delete input.dataset.selectedLocationLon;
                };

                const cancelPendingSuggestions = () => {
                    clearTimeout(debounceTimer);
                    debounceTimer = null;
                    suggestionsRequestId++;

                    if (suggestionsController) {
                        suggestionsController.abort();
                        suggestionsController = null;
                    }

                    return suggestionsRequestId;
                };

                const hideSuggestions = () => {
                    suggestionsWrap.classList.add('hidden');
                    searchWrap?.classList.remove('has-suggestions');
                    input.setAttribute('aria-expanded', 'false');
                    input.removeAttribute('aria-activedescendant');
                    currentSuggestions = [];
                    activeSuggestionIndex = -1;
                    suggestionsWrap.innerHTML = '';
                };

                const showSuggestions = () => {
                    suggestionsWrap.classList.remove('hidden');
                    searchWrap?.classList.add('has-suggestions');
                    input.setAttribute('aria-expanded', 'true');
                };

                const renderEmptyState = (message, icon = '⌕') => {
                    suggestionsWrap.innerHTML = `
                        <div class="suggestion-state" role="status" aria-live="polite">
                            <span class="suggestion-state-icon" aria-hidden="true">${icon}</span>
                            <span>${this.escapeHtml(message)}</span>
                        </div>
                    `;
                    showSuggestions();
                };

                const renderSuggestions = () => {
                    suggestionsWrap.innerHTML = currentSuggestions.map((item, index) => `
                        <div id="${input.id}-suggestion-${index}" class="suggestion-item" role="option" aria-selected="false" data-index="${index}">
                            <span class="suggestion-icon">${getLocationSuggestionIcon(item.kind)}</span>
                            <span class="suggestion-content">
                                <span class="suggestion-title">${this.escapeHtml(item.title)}</span>
                                <span class="suggestion-subtitle">${this.escapeHtml(item.subtitle)}</span>
                            </span>
                        </div>
                    `).join('');
                    showSuggestions();
                };

                const setActiveSuggestion = (index) => {
                    if (!currentSuggestions.length) return;

                    activeSuggestionIndex = index;
                    suggestionsWrap.querySelectorAll('.suggestion-item').forEach((element, itemIndex) => {
                        const isActive = itemIndex === activeSuggestionIndex;
                        element.classList.toggle('active', isActive);
                        element.setAttribute('aria-selected', String(isActive));
                    });

                    input.setAttribute('aria-activedescendant', `${input.id}-suggestion-${activeSuggestionIndex}`);
                    suggestionsWrap.querySelector('.suggestion-item.active')?.scrollIntoView({ block: 'nearest' });
                };

                const selectSuggestion = (item) => {
                    cancelPendingSuggestions();
                    const fullText = item.title + (item.subtitle ? `, ${item.subtitle}` : '');
                    input.value = fullText;
                    input.dataset.selectedLocationValue = fullText;
                    input.dataset.selectedLocationTitle = item.title;
                    input.dataset.selectedLocationLat = String(item.lat);
                    input.dataset.selectedLocationLon = String(item.lon);
                    hideSuggestions();
                };

                suggestionsWrap.addEventListener('click', (event) => {
                    const row = event.target.closest('.suggestion-item');
                    if (!row) return;

                    const index = Number.parseInt(row.dataset.index, 10);
                    if (currentSuggestions[index]) {
                        selectSuggestion(currentSuggestions[index]);
                    }
                });

                input.addEventListener('input', () => {
                    const val = input.value.trim();
                    if (input.dataset.selectedLocationValue !== val) clearSelection();

                    const requestId = cancelPendingSuggestions();
                    currentSuggestions = [];
                    activeSuggestionIndex = -1;
                    input.removeAttribute('aria-activedescendant');

                    if (val.length < 2) {
                        hideSuggestions();
                        return;
                    }

                    renderEmptyState('Cerco luoghi…', '');
                    debounceTimer = setTimeout(async () => {
                        const controller = typeof AbortController === 'function'
                            ? new AbortController()
                            : null;
                        suggestionsController = controller;

                        try {
                            const suggestions = await API.getSearchSuggestions(val, {
                                signal: controller?.signal
                            });
                            if (requestId !== suggestionsRequestId || val !== input.value.trim()) return;

                            currentSuggestions = suggestions || [];
                            if (!currentSuggestions.length) {
                                renderEmptyState('Nessun risultato. Premi Invio per cercare comunque.');
                                return;
                            }

                            renderSuggestions();
                        } catch (err) {
                            if (err?.name === 'AbortError' || requestId !== suggestionsRequestId) return;
                            console.warn('Errore recupero suggerimenti percorso:', err);
                            renderEmptyState('Suggerimenti non disponibili. Premi Invio per cercare.');
                        } finally {
                            if (suggestionsController === controller) suggestionsController = null;
                        }
                    }, 300);
                });

                input.addEventListener('keydown', (event) => {
                    if (event.key === 'ArrowDown' && currentSuggestions.length) {
                        event.preventDefault();
                        const nextIndex = activeSuggestionIndex < 0
                            ? 0
                            : (activeSuggestionIndex + 1) % currentSuggestions.length;
                        setActiveSuggestion(nextIndex);
                        return;
                    }

                    if (event.key === 'ArrowUp' && currentSuggestions.length) {
                        event.preventDefault();
                        const previousIndex = activeSuggestionIndex < 0
                            ? currentSuggestions.length - 1
                            : (activeSuggestionIndex - 1 + currentSuggestions.length) % currentSuggestions.length;
                        setActiveSuggestion(previousIndex);
                        return;
                    }

                    if (event.key === 'Escape') {
                        cancelPendingSuggestions();
                        hideSuggestions();
                        return;
                    }

                    if (event.key !== 'Enter') return;

                    const selectedSuggestion = currentSuggestions[activeSuggestionIndex] || currentSuggestions[0];
                    if (selectedSuggestion) {
                        event.preventDefault();
                        selectSuggestion(selectedSuggestion);
                        return;
                    }

                    const query = input.value.trim();
                    const isCurrentLocation = input === startInput && query.toLowerCase().includes('posizione');
                    if (query.length < 2 || isCurrentLocation) return;

                    event.preventDefault();
                    const requestId = cancelPendingSuggestions();
                    hideSuggestions();
                    API.geocode(query).then((location) => {
                        if (requestId !== suggestionsRequestId || input.value.trim() !== query) return;
                        selectSuggestion({
                            title: location.nome || query,
                            subtitle: '',
                            lat: location.lat,
                            lon: location.lon
                        });
                    }).catch(() => {
                        if (requestId !== suggestionsRequestId || input.value.trim() !== query) return;
                        renderEmptyState('Luogo non trovato. Controlla la ricerca.');
                    });
                });

                return {
                    hide() {
                        cancelPendingSuggestions();
                        hideSuggestions();
                    },
                    clearSelection
                };
            };

            const startAutocomplete = setupRouteAutocomplete(
                startInput,
                document.getElementById('routeStartSuggestions')
            );
            const destAutocomplete = setupRouteAutocomplete(
                destInput,
                document.getElementById('routeDestSuggestions')
            );
            const hideRouteSuggestions = () => {
                startAutocomplete.hide();
                destAutocomplete.hide();
            };

            document.addEventListener('click', (event) => {
                if (!event.target.closest('#routeModalCard .route-search-wrap')) {
                    hideRouteSuggestions();
                }
            });

            const setRouteInputLocation = (input, { lat, lon, label }) => {
                if (!input) return;
                input.value = label;
                input.dataset.selectedLocationValue = label;
                input.dataset.selectedLocationTitle = label;
                input.dataset.selectedLocationLat = String(lat);
                input.dataset.selectedLocationLon = String(lon);
            };

            const btnRouteStartGps = document.getElementById('btnRouteStartGps');
            const btnRouteStartMap = document.getElementById('btnRouteStartMap');
            const btnRouteDestMap = document.getElementById('btnRouteDestMap');
            const btnRouteSwap = document.getElementById('btnRouteSwap');
            const mapPickerBanner = document.getElementById('mapPickerBanner');
            const mapPickerBannerText = document.getElementById('mapPickerBannerText');
            const btnCancelMapPick = document.getElementById('btnCancelMapPick');

            const applyCurrentPositionToStart = (lat, lon) => {
                setRouteInputLocation(startInput, {
                    lat,
                    lon,
                    label: 'La mia posizione attuale'
                });
                hideRouteSuggestions();
                this.showToast('📍 Partenza: posizione attuale');
            };

            if (btnRouteStartGps) {
                btnRouteStartGps.addEventListener('click', () => {
                    if (Number.isFinite(FuelMap.userLat) && Number.isFinite(FuelMap.userLon)) {
                        applyCurrentPositionToStart(FuelMap.userLat, FuelMap.userLon);
                        return;
                    }
                    if (!navigator.geolocation) {
                        this.showToast('⚠️ GPS non disponibile: tocca 🗺️ per scegliere sulla mappa');
                        return;
                    }
                    this.showToast('📡 Ricerca posizione GPS in corso...');
                    navigator.geolocation.getCurrentPosition(
                        (pos) => {
                            const { latitude, longitude } = pos.coords;
                            FuelMap.setUserPosition(latitude, longitude);
                            applyCurrentPositionToStart(latitude, longitude);
                        },
                        () => {
                            this.showToast('⚠️ GPS non attivo: usa 🗺️ per scegliere la partenza sulla mappa');
                        },
                        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
                    );
                });
            }

            const cancelMapPicking = ({ reopenModal = true } = {}) => {
                FuelMap.cancelPointPick();
                if (mapPickerBanner) mapPickerBanner.classList.add('hidden');
                if (reopenModal) routeModal.classList.remove('hidden');
            };

            const beginMapPicking = (targetField) => {
                const targetInput = targetField === 'start' ? startInput : destInput;
                const labelText = targetField === 'start'
                    ? '📍 Tocca la mappa per scegliere la Partenza'
                    : '📍 Tocca la mappa per scegliere la Destinazione';

                hideRouteSuggestions();
                this.closeSheet();
                routeModal.classList.add('hidden');

                if (mapPickerBannerText) mapPickerBannerText.textContent = labelText;
                if (mapPickerBanner) mapPickerBanner.classList.remove('hidden');

                FuelMap.startPointPick(async (lat, lon) => {
                    if (mapPickerBanner) mapPickerBanner.classList.add('hidden');
                    const fallbackLabel = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
                    setRouteInputLocation(targetInput, { lat, lon, label: fallbackLabel });
                    routeModal.classList.remove('hidden');

                    const resolved = await API.reverseGeocode(lat, lon);
                    if (targetInput.dataset.selectedLocationValue === fallbackLabel) {
                        setRouteInputLocation(targetInput, {
                            lat,
                            lon,
                            label: resolved?.nome || fallbackLabel
                        });
                    }
                    this.showToast(`📍 ${targetField === 'start' ? 'Partenza' : 'Destinazione'} impostata`);
                });
            };

            btnRouteStartMap?.addEventListener('click', () => beginMapPicking('start'));
            btnRouteDestMap?.addEventListener('click', () => beginMapPicking('dest'));
            btnCancelMapPick?.addEventListener('click', () => cancelMapPicking({ reopenModal: true }));

            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && FuelMap.isPickingPoint) {
                    cancelMapPicking({ reopenModal: true });
                }
            });

            btnRouteSwap?.addEventListener('click', () => {
                hideRouteSuggestions();
                if (
                    startInput.value.toLowerCase().includes('posizione') &&
                    !startInput.dataset.selectedLocationLat &&
                    Number.isFinite(FuelMap.userLat) &&
                    Number.isFinite(FuelMap.userLon)
                ) {
                    setRouteInputLocation(startInput, {
                        lat: FuelMap.userLat,
                        lon: FuelMap.userLon,
                        label: 'La mia posizione attuale'
                    });
                }

                const snapshotInput = (el) => ({
                    value: el.value,
                    selectedValue: el.dataset.selectedLocationValue,
                    selectedTitle: el.dataset.selectedLocationTitle,
                    selectedLat: el.dataset.selectedLocationLat,
                    selectedLon: el.dataset.selectedLocationLon
                });
                const restoreSnapshot = (el, snap) => {
                    el.value = snap.value || '';
                    const keys = [
                        ['selectedLocationValue', snap.selectedValue],
                        ['selectedLocationTitle', snap.selectedTitle],
                        ['selectedLocationLat', snap.selectedLat],
                        ['selectedLocationLon', snap.selectedLon]
                    ];
                    for (const [k, v] of keys) {
                        if (v !== undefined && v !== '') {
                            el.dataset[k] = v;
                        } else {
                            delete el.dataset[k];
                        }
                    }
                };

                const sSnap = snapshotInput(startInput);
                const dSnap = snapshotInput(destInput);
                restoreSnapshot(startInput, dSnap);
                restoreSnapshot(destInput, sSnap);
            });

            btnOpenRoute.addEventListener('click', () => {
                if (!routeModal.classList.contains('hidden')) hideRouteSuggestions();
                routeModal.classList.toggle('hidden');
                if (!routeModal.classList.contains('hidden')) {
                    this.syncFilterControls();
                    if (FuelMap.userLat && FuelMap.userLon && (!startInput.value || startInput.value.includes('posizione'))) {
                        setRouteInputLocation(startInput, {
                            lat: FuelMap.userLat,
                            lon: FuelMap.userLon,
                            label: 'La mia posizione attuale'
                        });
                    }
                    destInput.focus();
                }
            });

            if (btnCloseRoute) {
                btnCloseRoute.addEventListener('click', () => {
                    hideRouteSuggestions();
                    routeModal.classList.add('hidden');
                });
            }

            if (btnClearRoute) {
                btnClearRoute.addEventListener('click', () => {
                    hideRouteSuggestions();
                    this.isRouteModeActive = false;
                    this.currentRouteStart = null;
                    this.currentRouteDest = null;
                    this.currentPitStops = [];
                    this.currentPitStopsCountKnown = true;
                    FuelMap.clearRoute();
                    btnClearRoute.classList.add('hidden');
                    destInput.value = '';
                    destAutocomplete.clearSelection();
                    routeModal.classList.add('hidden');
                    this.closeSheet();
                    this.loadDistributori(this.currentLat, this.currentLon);
                    this.showToast('Tracciato percorso rimosso');
                });
            }

            // Slider Autonomia Residua (Pit-Stop Planner)
            const sliderAutonomia = document.getElementById('inputAutonomia');
            const lblAutonomia = document.getElementById('lblAutonomiaVal');
            if (sliderAutonomia && lblAutonomia) {
                sliderAutonomia.addEventListener('input', (e) => {
                    lblAutonomia.textContent = `${e.target.value} km`;
                });
            }

            if (btnCalcRoute) {
                btnCalcRoute.addEventListener('click', () => this.calculateRouteAndFindFuel());
            }
        }
    },

    async calculateRouteAndFindFuel() {
        const startInput = document.getElementById('routeStartInput');
        const destInput = document.getElementById('routeDestInput');
        const carbSelect = document.getElementById('routeCarbSelect');
        const typeSelect = document.getElementById('routeTypeSelect');
        const routeModal = document.getElementById('routeModalCard');
        const btnCalc = document.getElementById('btnCalcRoute');
        const btnClear = document.getElementById('btnClearRoute');
        const sliderAutonomia = document.getElementById('inputAutonomia');
        const refillAutonomyInput = document.getElementById('inputAutonomiaRifornimento');

        const startVal = startInput.value.trim();
        const destVal = destInput.value.trim();
        const carburante = carbSelect.value;
        const preferenza = typeSelect ? typeSelect.value : 'tutte';
        const includiChiusi = this.activeFilters.mostraChiusi;
        const autonomiaKm = sliderAutonomia ? parseInt(sliderAutonomia.value, 10) : 250;
        const refillAutonomyValue = refillAutonomyInput?.value.trim() || '';
        const refillAutonomiaKm = refillAutonomyValue === ''
            ? null
            : Number.parseInt(refillAutonomyValue, 10);
        const getSelectedLocation = (input, value) => {
            if (!input || input.dataset.selectedLocationValue !== value) return null;

            const lat = Number(input.dataset.selectedLocationLat);
            const lon = Number(input.dataset.selectedLocationLon);
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

            return {
                lat,
                lon,
                nome: input.dataset.selectedLocationTitle || value
            };
        };

        if (!destVal) {
            this.showToast('⚠️ Inserisci una destinazione (es. Firenze)');
            destInput.focus();
            return;
        }

        if (
            refillAutonomyValue !== '' &&
            (!Number.isFinite(refillAutonomiaKm) || refillAutonomiaKm < 50 || refillAutonomiaKm > 1500)
        ) {
            this.showToast('⚠️ L’autonomia dopo il rifornimento deve essere tra 50 e 1500 km.');
            refillAutonomyInput?.focus();
            return;
        }

        btnCalc.disabled = true;
        btnCalc.innerHTML = '<span>⏳ Calcolo il percorso...</span>';

        try {
            // Risolvi partenza e destinazione in parallelo quando servono i geocoder.
            const selectedStartLocation = getSelectedLocation(startInput, startVal);
            let startCoordPromise;
            if (startVal.toLowerCase().includes('posizione') && FuelMap.userLat && FuelMap.userLon) {
                startCoordPromise = Promise.resolve({ lat: FuelMap.userLat, lon: FuelMap.userLon, nome: 'La mia posizione' });
            } else if (selectedStartLocation) {
                startCoordPromise = Promise.resolve(selectedStartLocation);
            } else if (startVal) {
                startCoordPromise = API.geocode(startVal);
            } else if (FuelMap.userLat && FuelMap.userLon) {
                startCoordPromise = Promise.resolve({ lat: FuelMap.userLat, lon: FuelMap.userLon, nome: 'La mia posizione' });
            } else {
                startCoordPromise = Promise.resolve({ lat: this.currentLat, lon: this.currentLon, nome: 'Roma' });
            }

            const selectedDestination = getSelectedLocation(destInput, destVal);
            const destinationPromise = selectedDestination
                ? Promise.resolve(selectedDestination)
                : API.geocode(destVal);
            const [startCoord, destCoord] = await Promise.all([
                startCoordPromise,
                destinationPromise
            ]);

            // Salva coordinate correnti per waypoint Google Maps
            this.currentRouteStart = startCoord;
            this.currentRouteDest = destCoord;

            // 3. Calcola tracciato stradale OSRM
            const route = await API.getOsrmRoute(startCoord.lon, startCoord.lat, destCoord.lon, destCoord.lat);

            // 4. Disegna percorso blu sulla mappa
            FuelMap.drawRoute(route.geometry);

            // 5. Cerca distributori o colonnine EV lungo il buffer del tracciato
            const isEvRoute = carburante === 'elettrico';
            btnCalc.innerHTML = isEvRoute
                ? '<span>⚡ Cerco le colonnine EV lungo la tratta...</span>'
                : '<span>⛽ Cerco le pompe lungo la tratta...</span>';

            let stations = [];
            if (isEvRoute) {
                const evRes = await API.getColonnineSuPercorso(
                    route.geometry,
                    preferenza,
                    autonomiaKm,
                    includiChiusi,
                    this.activeFilters.soloEconomico ? 50 : null
                );
                stations = (Array.isArray(evRes?.colonnine) ? evRes.colonnine : []).map((c) => ({ ...c, tipo: 'ev' }));
            } else {
                const fuelRes = await API.getDistributoriSuPercorso(
                    route.geometry,
                    carburante,
                    preferenza,
                    autonomiaKm,
                    includiChiusi
                );
                stations = Array.isArray(fuelRes?.distributori) ? fuelRes.distributori : [];
            }

            if (!stations || stations.length === 0) {
                this.showToast(isEvRoute
                    ? 'Nessuna colonnina EV trovata direttamente sul tracciato'
                    : 'Nessun distributore aperto trovato direttamente sul tracciato');
                return;
            }

            // Attiva la modalità percorso (garantisce che escano SOLO le stazioni del percorso)
            this.isRouteModeActive = true;

            const distTotKm = route.distance / 1000;
            const mins = (route.duration / 60).toFixed(0);

            // 6. Calcolo Pit-Stop Planner: progressione e finestra di sosta sicura
            const { cumDist } = this.calculateStationRouteProgress(
                route.geometry.coordinates,
                stations,
                distTotKm
            );
            const routePlan = carburante === 'tutte'
                ? {
                    pitStops: [],
                    safeWindows: [],
                    complete: false,
                    remainingDistanceKm: distTotKm
                }
                : this.planRoutePitStops(
                    stations.filter((station) => station.stato !== 'chiuso'),
                    autonomiaKm,
                    refillAutonomiaKm,
                    distTotKm,
                    carburante
                );
            const { pitStops, safeWindows, complete, remainingDistanceKm } = routePlan;
            this.currentPitStops = pitStops;
            this.currentPitStopsCountKnown =
                distTotKm <= autonomiaKm || (complete && refillAutonomiaKm !== null);
            FuelMap.drawRefuelZones(route.geometry.coordinates, cumDist, safeWindows);

            const unitIcon = isEvRoute ? '⚡' : '⛽';
            const stopWordPlural = isEvRoute ? 'colonnine' : 'pompe';
            if (distTotKm > autonomiaKm) {
                if (carburante === 'tutte') {
                    this.showToast('Per suggerire le soste in base all’autonomia, scegli il carburante del veicolo.');
                } else if (refillAutonomiaKm === null && pitStops.length) {
                    const reserveWarning = pitStops[0].inSafeZone
                        ? ''
                        : ` La ${isEvRoute ? 'colonnina' : 'pompa'} è vicina al limite dell’autonomia.`;
                    this.showToast(`${unitIcon} Prima sosta al km ${pitStops[0].progressioneKm.toFixed(0)}.${reserveWarning} Inserisci l’autonomia prevista dopo ${isEvRoute ? 'la ricarica' : 'il rabbocco'} per stimare le altre.`);
                } else if (complete) {
                    const reserveWarning = pitStops.some((stop) => !stop.inSafeZone)
                        ? ` Almeno una ${isEvRoute ? 'colonnina' : 'pompa'} è vicina al limite dell’autonomia.`
                        : '';
                    this.showToast(`${unitIcon} Servono ${pitStops.length} soste per ${distTotKm.toFixed(0)} km. Le trovi numerate sulla mappa.${reserveWarning}`);
                } else if (pitStops.length) {
                    this.showToast(`⚠️ Ho trovato ${pitStops.length} soste, ma non ${stopWordPlural} entro autonomia per gli ultimi ${remainingDistanceKm.toFixed(0)} km.`);
                } else {
                    this.showToast(`⚠️ Autonomia insufficiente: non ho trovato ${stopWordPlural} entro ${autonomiaKm} km dalla partenza.`);
                }
            } else {
                this.showToast(`🟢 Autonomia sufficiente (${autonomiaKm} km su ${distTotKm.toFixed(0)} km). ${stations.length} ${stopWordPlural} sul tragitto (~${mins} min)!`);
            }

            // Trova anche la stazione più conveniente (prezzo minimo per carburanti, potenza max per EV)
            const routePrice = (station) => {
                if (carburante !== 'tutte' && !isEvRoute) {
                    const price = Number.parseFloat(station[`prezzo_${carburante}`]);
                    return Number.isFinite(price) && price > 0 ? price : Infinity;
                }
                return Infinity;
            };

            let minPrice = Infinity;
            let maxPowerKw = -1;
            let cheapestStation = null;
            if (isEvRoute) {
                stations.forEach((c) => {
                    const kw = Number(c.potenza_max_kw) || 0;
                    if (kw > maxPowerKw) {
                        maxPowerKw = kw;
                        cheapestStation = c;
                    }
                });
            } else if (carburante !== 'tutte') {
                stations.forEach(d => {
                    const p = routePrice(d);
                    if (p < minPrice) {
                        minPrice = p;
                        cheapestStation = d;
                    }
                });
            }

            const cheapestId = cheapestStation ? cheapestStation.id : null;
            this.cheapestStationId = isEvRoute ? null : cheapestId;

            // 7. Mostra ESCLUSIVAMENTE le stazioni sul percorso con indicatori sosta/corona
            let displayStations = stations;
            if (this.activeFilters.soloEconomico && !isEvRoute) {
                if (carburante === 'tutte') {
                    const averagesByFuel = {};
                    ['benzina', 'diesel', 'gpl', 'metano'].forEach((fuel) => {
                        const prices = stations
                            .filter((station) => station[`${fuel}_disponibile`] === true)
                            .map((station) => Number.parseFloat(station[`prezzo_${fuel}`]))
                            .filter((price) => Number.isFinite(price) && price > 0);
                        if (prices.length) {
                            averagesByFuel[fuel] = prices.reduce((sum, price) => sum + price, 0) / prices.length;
                        }
                    });

                    displayStations = stations.filter((station) =>
                        station.isRecommendedPitStop ||
                        Object.entries(averagesByFuel).some(([fuel, average]) => {
                            const price = Number.parseFloat(station[`prezzo_${fuel}`]);
                            return station[`${fuel}_disponibile`] === true &&
                                Number.isFinite(price) &&
                                price > 0 &&
                                price <= average;
                        })
                    );
                } else {
                    const pricedStations = stations
                        .map((station) => ({ station, price: routePrice(station) }))
                        .filter((entry) => Number.isFinite(entry.price));
                    const averagePrice = pricedStations.length
                        ? pricedStations.reduce((sum, entry) => sum + entry.price, 0) / pricedStations.length
                        : null;

                    if (averagePrice !== null) {
                        displayStations = stations.filter((station) =>
                            station.isRecommendedPitStop || routePrice(station) <= averagePrice
                        );
                    }
                }
            }

            FuelMap.renderDistributori(
                displayStations,
                isEvRoute ? null : cheapestId,
                carburante === 'tutte' ? null : carburante
            );

            btnClear.classList.remove('hidden');
            routeModal.classList.add('hidden');

            // Evidenzia il piano e la prima sosta consigliata.
            if (pitStops.length) {
                DynamicIsland.showPitStop(
                    pitStops[0],
                    pitStops[0].progressioneKm,
                    this.currentPitStopsCountKnown ? pitStops.length : null
                );
            } else if (isEvRoute) {
                DynamicIsland.showStatus(`${displayStations.length} colonnine EV sul percorso`, '⚡', 5000);
            } else if (cheapestStation) {
                DynamicIsland.showDeal(cheapestStation, `Al km ${Math.round(cheapestStation.progressioneKm || 0)}`, true);
            } else if (carburante === 'tutte') {
                DynamicIsland.showStatus(`${displayStations.length} pompe sul percorso`, '⛽', 5000);
            }

            // 8. Apri subito la sosta consigliata se necessaria per autonomia, oppure la più economica/veloce
            const bestToOpen = pitStops[0] || cheapestStation || stations[0];
            if (bestToOpen) {
                setTimeout(() => {
                    this.openSheet(bestToOpen, !isEvRoute && bestToOpen.id === cheapestId);
                }, 700);
            }

        } catch (err) {
            console.error('Errore percorso:', err);
            this.showToast(`❌ ${err.message || 'Errore durante la ricerca'}`);
        } finally {
            btnCalc.disabled = false;
            btnCalc.innerHTML = '<span>🔍 Trova Pompe sul Percorso</span>';
        }
    },

    planRoutePitStops(stations, initialAutonomyKm, refillAutonomyKm, totalDistanceKm, fuel) {
        const pitStops = [];
        const safeWindows = [];
        const usedStationIds = new Set();
        let lastStopKm = 0;
        let rangeForNextLegKm = initialAutonomyKm;
        const maxIterations = 100;

        const getSafeWindow = (rangeKm, startKm) => {
            const endOffsetKm = Math.min(
                rangeKm * 0.9,
                rangeKm - Math.max(5, rangeKm * 0.05)
            );
            const startOffsetKm = Math.max(
                0,
                endOffsetKm - Math.max(5, rangeKm * 0.1)
            );

            return {
                startKm: startKm + startOffsetKm,
                endKm: Math.min(totalDistanceKm, startKm + endOffsetKm)
            };
        };

        const stationPrice = (station) => {
            const rawPrice = station[`prezzo_${fuel}`] ?? station.prezzo_benzina ?? station.prezzo_diesel;
            const price = Number.parseFloat(rawPrice);
            return Number.isFinite(price) && price > 0 ? price : Infinity;
        };

        for (let index = 0; index < maxIterations; index++) {
            if (totalDistanceKm - lastStopKm <= rangeForNextLegKm) break;

            const safeWindow = getSafeWindow(rangeForNextLegKm, lastStopKm);
            const reachableEndKm = Math.min(
                totalDistanceKm,
                lastStopKm + rangeForNextLegKm
            );
            const candidatesInReach = stations.filter((station) => {
                const progressKm = Number(station.progressioneKm);
                return Number.isFinite(progressKm) &&
                    progressKm > lastStopKm + 5 &&
                    progressKm <= reachableEndKm &&
                    !usedStationIds.has(String(station.id));
            });
            const safeCandidates = candidatesInReach.filter((station) =>
                station.progressioneKm >= safeWindow.startKm &&
                station.progressioneKm <= safeWindow.endKm
            );
            const candidates = safeCandidates.length
                ? safeCandidates
                : candidatesInReach;

            if (!candidates.length) break;

            const furthestCandidateKm = Math.max(
                ...candidates.map((station) => Number(station.progressioneKm))
            );
            const priceToleranceKm = Math.min(3, rangeForNextLegKm * 0.05);
            const preferredCandidates = candidates.filter((station) =>
                furthestCandidateKm - Number(station.progressioneKm) <= priceToleranceKm
            );
            preferredCandidates.sort((first, second) => {
                if (fuel === 'elettrico') {
                    const powerDiff = (Number(second.potenza_max_kw) || 0) - (Number(first.potenza_max_kw) || 0);
                    if (powerDiff !== 0) return powerDiff;
                    return second.progressioneKm - first.progressioneKm;
                }
                const priceDifference = stationPrice(first) - stationPrice(second);
                if (priceDifference !== 0) return priceDifference;
                return second.progressioneKm - first.progressioneKm;
            });

            const stop = preferredCandidates[0];
            const stopKm = Number(stop.progressioneKm);
            if (!Number.isFinite(stopKm) || stopKm <= lastStopKm + 5) break;

            stop.isRecommendedPitStop = true;
            stop.pitStopNumber = pitStops.length + 1;
            stop.inSafeZone = safeCandidates.includes(stop);
            stop.safeWindowStartKm = safeWindow.startKm;
            stop.safeWindowEndKm = safeWindow.endKm;
            pitStops.push(stop);
            usedStationIds.add(String(stop.id));

            if (stop.inSafeZone) {
                safeWindows.push({
                    startKm: safeWindow.startKm,
                    endKm: safeWindow.endKm,
                    number: stop.pitStopNumber
                });
            }

            lastStopKm = stopKm;
            if (refillAutonomyKm === null) break;
            rangeForNextLegKm = refillAutonomyKm;
        }

        const remainingDistanceKm = Math.max(0, totalDistanceKm - lastStopKm);
        const complete = pitStops.length === 0
            ? remainingDistanceKm <= initialAutonomyKm
            : refillAutonomyKm !== null && remainingDistanceKm <= refillAutonomyKm;

        return {
            pitStops,
            safeWindows,
            complete,
            remainingDistanceKm
        };
    },

    // Calcola la progressione chilometrica di ogni distributore rispetto al tracciato
    calculateStationRouteProgress(routeCoordinates, stations, totalRouteDistanceKm = null) {
        const cumDist = [0];
        for (let i = 1; i < routeCoordinates.length; i++) {
            const p1 = routeCoordinates[i - 1];
            const p2 = routeCoordinates[i];
            const segDist = this.haversineMeters(p1[1], p1[0], p2[1], p2[0]);
            cumDist.push(cumDist[i - 1] + segDist);
        }

        const geometricDistanceM = cumDist[cumDist.length - 1];
        const expectedDistanceM = Number(totalRouteDistanceKm) * 1000;
        let distanceScale = 1;
        if (
            Number.isFinite(expectedDistanceM) &&
            expectedDistanceM > 0 &&
            geometricDistanceM > 0
        ) {
            distanceScale = expectedDistanceM / geometricDistanceM;
            for (let index = 1; index < cumDist.length; index++) {
                cumDist[index] *= distanceScale;
            }
        }

        stations.forEach(d => {
            const routeProgressM = Number(d.progress_m);
            if (Number.isFinite(routeProgressM) && routeProgressM >= 0) {
                d.progressioneKm = (routeProgressM * distanceScale) / 1000;
                return;
            }

            let minDist = Infinity;
            let bestIdx = 0;
            const step = routeCoordinates.length > 3000 ? 2 : 1;
            for (let i = 0; i < routeCoordinates.length; i += step) {
                const pt = routeCoordinates[i];
                const dist = this.haversineMeters(d.lat, d.lon, pt[1], pt[0]);
                if (dist < minDist) {
                    minDist = dist;
                    bestIdx = i;
                }
            }
            const lastIndex = routeCoordinates.length - 1;
            if (lastIndex % step !== 0) {
                const lastPoint = routeCoordinates[lastIndex];
                const lastPointDist = this.haversineMeters(
                    d.lat,
                    d.lon,
                    lastPoint[1],
                    lastPoint[0]
                );
                if (lastPointDist < minDist) bestIdx = lastIndex;
            }
            d.progressioneKm = cumDist[bestIdx] / 1000;
        });

        stations.sort((a, b) => a.progressioneKm - b.progressioneKm);
        return { cumDist, totalDistKm: cumDist[cumDist.length - 1] / 1000 };
    },

    haversineMeters(lat1, lon1, lat2, lon2) {
        const R = 6371e3;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                  Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                  Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    },

    // --- Geolocalizzazione ---
    locateUser({ flyToUser = true } = {}) {
        if (flyToUser) {
            this.updatePill('Localizzazione in corso...', true);
        }
        if (!navigator.geolocation) {
            if (flyToUser) {
                this.updatePill('Geolocalizzazione non supportata');
                this.loadDefault();
            }
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const { latitude, longitude } = pos.coords;
                FuelMap.setUserPosition(latitude, longitude);

                if (flyToUser) {
                    this.currentLat = latitude;
                    this.currentLon = longitude;
                    FuelMap.flyTo(latitude, longitude, 14);
                    this.loadDistributori(latitude, longitude);
                } else if (this.currentDistributore) {
                    // Aggiorna la distanza dalla stazione aperta tramite link condiviso
                    const distMeters = this.haversineMeters(
                        latitude,
                        longitude,
                        this.currentDistributore.lat,
                        this.currentDistributore.lon
                    );
                    const distKm = distMeters / 1000;
                    const distText = distKm < 1 ? `${Math.round(distMeters)} m da te` : `${distKm.toFixed(1)} km da te`;
                    const distEl = document.getElementById('sheetDistanza');
                    if (distEl) distEl.textContent = `📍 ${distText}`;
                }
            },
            (err) => {
                console.warn('Errore GPS:', err.message);
                if (flyToUser) {
                    this.updatePill('GPS non disponibile – mostro Roma');
                    this.loadDefault();
                }
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
        );
    },

    loadDefault() {
        this.currentLat = 41.9028;
        this.currentLon = 12.4964;
        this.loadDistributori(this.currentLat, this.currentLon);
    },

    // Chiamato automaticamente da Leaflet quando sposti la mappa
    onMapMoved() {
        // Se stiamo visualizzando le pompe di un percorso stradale, non sovrascriverle!
        if (this.isRouteModeActive) return;

        const { lat, lon, radius, zoom } = FuelMap.getCenterAndRadius();
        this.currentLat = lat;
        this.currentLon = lon;

        // Mostra il pulsante "Cerca in quest'area"
        const searchAreaBtn = document.getElementById('btnSearchArea');
        if (searchAreaBtn) searchAreaBtn.classList.remove('hidden');

        // Se lo zoom è troppo distante (vista tutta Italia), non auto-caricare
        if (zoom < 9) {
            this.updatePill('🔍 Ingrandisci la mappa per vedere i distributori', false);
            return;
        }

        clearTimeout(this.moveDebounceTimer);
        this.moveDebounceTimer = setTimeout(() => {
            this.loadDistributori(lat, lon, Math.max(radius, 8000));
            if (searchAreaBtn) searchAreaBtn.classList.add('hidden');
        }, 500);
    },

    // --- Carica distributori o colonnine EV ---
    async loadDistributori(lat, lon, raggio = 10000) {
        try {
            if (this.activeFilters.carburante === 'elettrico') {
                const data = await API.getColonnineVicine(lat, lon, raggio, {
                    soloAperti: !this.activeFilters.mostraChiusi,
                    minKw: this.activeFilters.soloEconomico ? 50 : null,
                    q: this.activeFilters.q
                });
                const chargers = (Array.isArray(data?.colonnine) ? data.colonnine : [])
                    .map((c) => ({ ...c, tipo: 'ev' }));

                this.cheapestStationId = null;
                this.currentAveragePrice = null;
                this.averagePricesByFuel = {};

                FuelMap.renderDistributori(chargers, null, 'elettrico');

                const n = chargers.length;
                if (data?.offline) {
                    this.updatePill(`📡 Offline — ${n} colonnin${n === 1 ? 'a' : 'e'} EV in cache`, false);
                } else {
                    this.updatePill(`${n} colonnin${n === 1 ? 'a' : 'e'} EV nell'area visibile`, false);
                }

                setTimeout(() => {
                    const statusPill = document.getElementById('statusPill');
                    if (statusPill) statusPill.classList.add('hidden');
                }, 3000);
                return;
            }

            const data = await API.getDistributoriVicini(lat, lon, raggio, this.activeFilters);
            const stations = Array.isArray(data?.distributori) ? data.distributori : [];

            // Calcolo medie per singolo carburante e distributore più conveniente per il filtro attivo
            const fuelTotals = {
                benzina: { sum: 0, count: 0 },
                diesel: { sum: 0, count: 0 },
                gpl: { sum: 0, count: 0 },
                metano: { sum: 0, count: 0 }
            };
            let minPrice = Infinity;
            let cheapestId = null;
            let totalPrice = 0;
            let countPrice = 0;

            stations.forEach(d => {
                for (const key of ['benzina', 'diesel', 'gpl', 'metano']) {
                    const val = Number.parseFloat(d[`prezzo_${key}`]);
                    if (Number.isFinite(val) && val > 0) {
                        fuelTotals[key].sum += val;
                        fuelTotals[key].count++;
                    }
                }

                const { price: p } = this.getStationPriceInfo(d);
                if (p !== null && p > 0) {
                    totalPrice += p;
                    countPrice++;
                    if (p < minPrice) {
                        minPrice = p;
                        cheapestId = d.id;
                    }
                }
            });

            this.averagePricesByFuel = {};
            for (const key of ['benzina', 'diesel', 'gpl', 'metano']) {
                this.averagePricesByFuel[key] = fuelTotals[key].count > 0
                    ? fuelTotals[key].sum / fuelTotals[key].count
                    : null;
            }

            const activeFuel = this.activeFilters.carburante;
            this.cheapestStationId = cheapestId;
            this.currentAveragePrice = (activeFuel && this.averagePricesByFuel[activeFuel])
                ? this.averagePricesByFuel[activeFuel]
                : (countPrice > 0 ? (totalPrice / countPrice) : null);

            // Se è attivo il filtro "👑 Economico", isola solo le stazioni top per convenienza
            let displayStations = stations;
            if (this.activeFilters.soloEconomico && this.currentAveragePrice) {
                displayStations = stations
                    .filter(d => {
                        const { price: p } = this.getStationPriceInfo(d);
                        return p !== null && p <= this.currentAveragePrice;
                    })
                    .sort((a, b) => {
                        const pa = this.getStationPriceInfo(a).price ?? 999;
                        const pb = this.getStationPriceInfo(b).price ?? 999;
                        return pa - pb;
                    });
            }

            // Renderizza con la corona d'oro al più economico e il prezzo corrispondente al filtro
            FuelMap.renderDistributori(displayStations, cheapestId, this.activeFilters.carburante);

            // Controllo Radar: notifica di sistema se c'è una pompa vicina a ottimo prezzo
            this.checkProximityPriceDeals(stations);

            const n = stations.length;
            if (data?.offline) {
                this.updatePill(`📡 Offline — ${n} distribut${n === 1 ? 'ore' : 'ori'} in cache`, false);
            } else {
                this.updatePill(`${n} distribut${n === 1 ? 'ore' : 'ori'} nell'area visibile`, false);
            }
            
            setTimeout(() => {
                const statusPill = document.getElementById('statusPill');
                if (statusPill) statusPill.classList.add('hidden');
            }, 3000);

        } catch (err) {
            console.error('Errore caricamento:', err);
            this.updatePill(
                err?.name === 'AbortError'
                    ? 'Il server impiega più tempo del previsto. Riprova tra poco.'
                    : 'Errore nel caricamento'
            );
        }
    },

    // --- Bottom Sheet ---
    openSheet(d, isCheapest = false) {
        const isEv = d.tipo === 'ev' || (Array.isArray(d.connettori) && !d.bandiera);
        if (isEv && d.tipo !== 'ev') {
            d = { ...d, tipo: 'ev' };
        }
        this.currentDistributore = d;
        const sheet = document.getElementById('bottomSheet');
        const overlay = document.getElementById('sheetOverlay');

        // Brand / Operatore e Nome
        const bandiera = isEv ? (d.operatore || 'Operatore EV') : (d.bandiera || 'Indipendente');
        const autostradaBadge = d.autostradale ? ' • 🛣️ In Autostrada' : '';
        document.getElementById('sheetBrandTag').textContent = isEv
            ? `⚡ ${bandiera}${autostradaBadge}`
            : `⛽ ${bandiera}${autostradaBadge}`;
        document.getElementById('sheetNome').textContent = d.nome || bandiera;
        document.getElementById('sheetIndirizzo').textContent = d.indirizzo ? `${d.indirizzo}, ${d.comune || ''}` : (d.comune || '');

        // Badge Miglior Prezzo (Corona) o Fascia Potenza EV
        const cheapestBadge = document.getElementById('sheetCheapestBadge');
        if (isEv) {
            const maxKw = Number(d.potenza_max_kw) || 0;
            if (maxKw >= 150) {
                cheapestBadge.textContent = '⚡ Ultra-Fast HPC';
                cheapestBadge.classList.remove('hidden');
            } else if (maxKw >= 50) {
                cheapestBadge.textContent = '⚡ Ricarica Fast';
                cheapestBadge.classList.remove('hidden');
            } else {
                cheapestBadge.classList.add('hidden');
            }
        } else if (isCheapest || d.id === this.cheapestStationId) {
            cheapestBadge.textContent = this.isRouteModeActive ? '👑 Più Economica del Viaggio' : '👑 Miglior Prezzo';
            cheapestBadge.classList.remove('hidden');
        } else {
            cheapestBadge.classList.add('hidden');
        }

        // Badge Sosta Consigliata per Autonomia (Pit-Stop Planner)
        const pitstopBadge = document.getElementById('sheetPitstopBadge');
        if (pitstopBadge) {
            if (d.isRecommendedPitStop) {
                const totalStops = this.currentPitStops.length || 1;
                pitstopBadge.textContent = d.pitStopNumber && this.currentPitStopsCountKnown
                    ? `🎯 Sosta ${d.pitStopNumber} di ${totalStops} consigliata`
                    : d.pitStopNumber
                        ? '🎯 Prima sosta consigliata'
                        : '🎯 Sosta Consigliata per Autonomia';
                pitstopBadge.classList.remove('hidden');
            } else if (d.inSafeZone) {
                pitstopBadge.textContent = '✅ Nella Finestra di Sosta';
                pitstopBadge.classList.remove('hidden');
            } else {
                pitstopBadge.classList.add('hidden');
            }
        }

        // Calcolo distanza reale dalla posizione GPS dell'utente
        let distanzaText = '📍 Attiva il GPS per calcolare la distanza';
        if (FuelMap.userLat && FuelMap.userLon) {
            const userPos = L.latLng(FuelMap.userLat, FuelMap.userLon);
            const stationPos = L.latLng(d.lat, d.lon);
            const distMeters = userPos.distanceTo(stationPos);
            
            if (distMeters < 1000) {
                distanzaText = `📍 ${Math.round(distMeters)} m da te`;
            } else {
                distanzaText = `📍 ${(distMeters / 1000).toFixed(1)} km da te`;
            }
        }
        if (d.progressioneKm !== undefined && this.isRouteModeActive) {
            distanzaText = `📍 Al km ${Math.round(d.progressioneKm)} del viaggio`;
            if (d.dist_tracciato_m !== undefined) {
                distanzaText += ` • 🛣️ A ${d.dist_tracciato_m}m dalla rotta`;
            }
        } else if (d.dist_tracciato_m !== undefined && this.isRouteModeActive) {
            distanzaText += ` • 🛣️ A ${d.dist_tracciato_m}m dalla rotta`;
        }
        document.getElementById('sheetDistanza').textContent = distanzaText;

        const conferme = d.conferme || 0;
        document.getElementById('sheetConferme').textContent = `${conferme} feedback`;

        // Link navigatore turn-by-turn con gestione multi-tappa
        const navBtn = document.getElementById('btnNavigate');
        const navText = navBtn.querySelector('span');
        const hasMultiStops = this.isRouteModeActive && Array.isArray(this.currentPitStops) && this.currentPitStops.length >= 2;
        navBtn.href = NavigationHelper.buildNavigationUrl('google_maps', {
            station: d,
            routeStart: this.currentRouteStart,
            routeDest: this.currentRouteDest,
            pitStops: this.currentPitStops,
            isRouteMode: this.isRouteModeActive,
            routeMode: hasMultiStops ? 'all_stops' : 'single_stop'
        });
        if (hasMultiStops) {
            if (navText) navText.textContent = `Naviga (${this.currentPitStops.length} Tappe)`;
        } else if (this.isRouteModeActive && this.currentRouteStart && this.currentRouteDest) {
            if (navText) navText.textContent = 'Naviga con Tappa';
        } else {
            if (navText) navText.textContent = 'Naviga';
        }

        // Stato Tasto Preferiti Salva
        const btnFav = document.getElementById('btnFavoriteStation');
        if (btnFav) {
            const isFav = this.isFavorite(d.id, isEv ? 'ev' : 'fuel');
            btnFav.classList.toggle('active', isFav);
            const spanText = btnFav.querySelector('span');
            if (spanText) spanText.textContent = isFav ? 'Salvato' : 'Salva';
        }

        // Badge stato
        const badge = document.getElementById('sheetBadge');
        const stato = d.stato || 'sconosciuto';
        badge.textContent = isEv
            ? (stato === 'aperto' ? 'Funzionante' : (stato === 'chiuso' ? 'Guasta' : 'Sconosciuto'))
            : stato;
        badge.className = `sheet-badge ${stato}`;

        // Griglia carburanti o connettori EV
        const fuelGridEl = document.getElementById('fuelGrid');
        const fuelSection = fuelGridEl?.closest('.sheet-section');
        const fuelSectionTitle = fuelSection?.querySelector('.sheet-section-title');
        const fuelSectionSub = fuelSection?.querySelector('.section-subtitle');
        const chartSection = document.getElementById('chartSection');
        const savingsSection = document.getElementById('savingsSection');
        const queueTitle = document.getElementById('queueIndicator')?.closest('.sheet-section')?.querySelector('.sheet-section-title');
        const btnApertoSpan = document.querySelector('.segment-btn[data-val="aperto"] span:last-child');
        const btnChiusoSpan = document.querySelector('.segment-btn[data-val="chiuso"] span:last-child');
        const attachSpan = document.querySelector('#btnTriggerPhoto span');

        document.querySelectorAll('.tag-chip[data-group="pompa"]').forEach((chip) => {
            chip.classList.toggle('hidden', isEv);
        });
        if (queueTitle) queueTitle.textContent = isEv ? 'Attesa alle Colonnine' : 'Attesa alle Pompe';
        if (btnApertoSpan) btnApertoSpan.textContent = isEv ? 'Funzionante' : 'È Aperto';
        if (btnChiusoSpan) btnChiusoSpan.textContent = isEv ? 'Guasta' : 'È Chiuso';
        if (attachSpan) attachSpan.textContent = isEv ? 'Allega foto colonnina' : 'Allega foto cartello o pompe';

        if (isEv) {
            if (fuelSectionTitle) fuelSectionTitle.textContent = 'Connettori & Potenza';
            if (fuelSectionSub) {
                const preseCount = d.punti_ricarica || (Array.isArray(d.connettori)
                    ? d.connettori.reduce((acc, c) => acc + (Number(c.count ?? c.quantita) || 1), 0)
                    : 1);
                const orarioSuffix = d.orario_apertura ? ` • ${d.orario_apertura}` : '';
                fuelSectionSub.textContent = `${preseCount} ${preseCount === 1 ? 'punto ricarica' : 'punti ricarica'}${orarioSuffix}`;
            }
            if (chartSection) chartSection.classList.add('hidden');
            if (savingsSection) savingsSection.classList.add('hidden');
            this.renderEvConnectors(d);
        } else {
            if (fuelSectionTitle) fuelSectionTitle.textContent = 'Prezzi & Disponibilità';
            if (fuelSectionSub) fuelSectionSub.textContent = 'Aggiornati oggi';
            if (chartSection) chartSection.classList.remove('hidden');
            this.renderFuelGrid(d);
            this.renderWeeklyChart(d);
            this.updateSavingsBadge();
        }

        // Indicatore coda a barre
        this.renderQueue(d.livello_coda || 0);

        // Visualizzazione Foto (Utente se c'è, altrimenti Brand / EV default con fallback sicuro)
        const photoSection = document.getElementById('photoSection');
        const imgPhoto = document.getElementById('imgStationPhoto');
        const badgePhoto = document.querySelector('.photo-badge');
        const fallbackSvg = isEv ? '/ev-default.svg' : '/station-default.svg';

        imgPhoto.onerror = () => {
            if (!imgPhoto.src.endsWith(fallbackSvg)) {
                imgPhoto.src = fallbackSvg;
            }
        };

        if (d.ultima_foto) {
            imgPhoto.src = d.ultima_foto;
            badgePhoto.textContent = '📸 Foto verificata community';
            badgePhoto.style.background = 'rgba(5, 150, 105, 0.85)';
        } else if (isEv) {
            imgPhoto.src = '/ev-default.svg';
            badgePhoto.textContent = `⚡ Colonnina ${bandiera}`;
            badgePhoto.style.background = 'rgba(6, 95, 70, 0.85)';
        } else {
            imgPhoto.src = getBrandPhoto(d.bandiera);
            badgePhoto.textContent = `🏢 Stazione ${bandiera}`;
            badgePhoto.style.background = 'rgba(0, 0, 0, 0.7)';
        }
        photoSection.classList.remove('hidden');

        // Link Google Street View 360
        const streetViewBtn = document.getElementById('btnStreetView');
        if (streetViewBtn) {
            streetViewBtn.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${d.lat},${d.lon}`;
        }

        // Reset modulo segnalazione
        this.resetReportForm();

        // Ultimo aggiornamento
        const agg = d.ultimo_aggiornamento 
            ? this.timeAgo(new Date(d.ultimo_aggiornamento)) 
            : 'Mai aggiornato';
        document.getElementById('sheetAggiornamento').textContent = `Ultimo aggiornamento: ${agg}`;

        sheet.classList.add('open');
        overlay.classList.add('active');
    },

    closeSheet() {
        document.getElementById('bottomSheet').classList.remove('open');
        document.getElementById('sheetOverlay').classList.remove('active');
        this.currentDistributore = null;
    },

    openNavPicker() {
        const d = this.currentDistributore;
        const overlay = document.getElementById('navPickerOverlay');
        if (!d || !overlay) return;

        const pitStops = Array.isArray(this.currentPitStops) ? this.currentPitStops : [];
        const hasRouteEndpoints = this.isRouteModeActive && this.currentRouteStart && this.currentRouteDest;
        const hasMultiStops = hasRouteEndpoints && pitStops.length >= 2;

        const summaryEl = document.getElementById('navPickerStopsSummary');
        const btnGoogleAll = document.getElementById('btnNavGoogleAll');
        const lblGoogleAllSub = document.getElementById('lblNavGoogleAllSub');
        const lblGoogleSingleSub = document.getElementById('lblNavGoogleSingleSub');
        const lblWazeSub = document.getElementById('lblNavWazeSub');
        const chkRemember = document.getElementById('chkRememberNavApp');

        if (summaryEl) {
            if (hasMultiStops) {
                const stopsList = pitStops.slice(0, 9).map((s, idx) => {
                    const num = s.pitStopNumber || idx + 1;
                    const name = this.escapeHtml(s.nome || s.operatore || s.bandiera || `Sosta ${num}`);
                    const km = Number.isFinite(Number(s.progressioneKm)) ? ` (km ${Math.round(s.progressioneKm)})` : '';
                    return `<div><b>${num}.</b> ${name}${km}</div>`;
                }).join('');
                const truncNote = pitStops.length > 9 ? '<div>…max 9 tappe su Google Maps</div>' : '';
                summaryEl.innerHTML = `<div><b>Viaggio con ${pitStops.length} soste calcolate:</b></div>${stopsList}${truncNote}`;
                summaryEl.classList.remove('hidden');
            } else {
                summaryEl.innerHTML = '';
                summaryEl.classList.add('hidden');
            }
        }

        if (btnGoogleAll) {
            btnGoogleAll.classList.toggle('hidden', !hasMultiStops);
        }
        if (lblGoogleAllSub && hasMultiStops) {
            const sentCount = Math.min(pitStops.length, 9);
            lblGoogleAllSub.textContent = `Partenza + tutte le ${sentCount} soste + destinazione finale`;
        }
        if (lblGoogleSingleSub) {
            lblGoogleSingleSub.textContent = hasMultiStops
                ? 'Solo tappa aperta + destinazione finale'
                : (hasRouteEndpoints ? 'Percorso con questa tappa fino a destinazione' : 'Naviga verso questa stazione');
        }
        if (lblWazeSub) {
            lblWazeSub.textContent = hasMultiStops
                ? 'Solo questa stazione (Waze supporta 1 tappa alla volta)'
                : 'Avvia navigazione su Waze';
        }
        if (chkRemember) {
            chkRemember.checked = false;
        }

        overlay.classList.remove('hidden');
    },

    closeNavPicker() {
        const overlay = document.getElementById('navPickerOverlay');
        if (overlay) overlay.classList.add('hidden');
    },

    launchNavigation(provider, { routeMode = 'all_stops' } = {}) {
        const d = this.currentDistributore;
        if (!d) return;

        const pitStops = Array.isArray(this.currentPitStops) ? this.currentPitStops : [];
        if (this.isRouteModeActive && pitStops.length >= 2 && provider !== 'google_maps') {
            this.showToast('Questo navigatore supporta 1 tappa alla volta: avvio verso questa stazione');
        }

        const url = NavigationHelper.buildNavigationUrl(provider, {
            station: d,
            routeStart: this.currentRouteStart,
            routeDest: this.currentRouteDest,
            pitStops,
            isRouteMode: this.isRouteModeActive,
            routeMode
        });
        if (!url || url === '#') return;

        if (provider === 'geo') {
            window.location.href = url;
            return;
        }

        const win = window.open(url, '_blank', 'noopener');
        if (!win) {
            window.location.href = url;
        }
    },

    renderFuelGrid(d) {
        const grid = document.getElementById('fuelGrid');
        const fuels = [
            { id: 'benzina', nome: 'Benzina', dot: 'dot-benzina', dispo: d.benzina_disponibile, prezzo: d.prezzo_benzina },
            { id: 'diesel',  nome: 'Diesel',  dot: 'dot-diesel',  dispo: d.diesel_disponibile,  prezzo: d.prezzo_diesel },
            { id: 'gpl',     nome: 'GPL',     dot: 'dot-gpl',     dispo: d.gpl_disponibile,     prezzo: d.prezzo_gpl },
            { id: 'metano',  nome: 'Metano',  dot: 'dot-metano',  dispo: d.metano_disponibile,  prezzo: d.prezzo_metano },
        ];

        grid.innerHTML = fuels.map(f => {
            if (f.dispo === null || f.dispo === undefined) return '';

            const dispoClass = f.dispo ? 'avail-ok' : 'avail-no';
            const dispoText = f.dispo ? (f.prezzo ? 'Disponibile' : 'Non comunicato') : 'Esaurito';
            
            let trendBadge = '';
            const fuelAvg = this.averagePricesByFuel[f.id];
            if (f.prezzo && fuelAvg) {
                const diff = parseFloat(f.prezzo) - fuelAvg;
                if (diff <= -0.015) {
                    trendBadge = `<span class="trend-pill trend-down">📉 Ottimo</span>`;
                } else if (diff >= 0.02) {
                    trendBadge = `<span class="trend-pill trend-up">📈 Caro</span>`;
                }
            }

            const prezzoFormatted = f.prezzo 
                ? `€ ${parseFloat(f.prezzo).toFixed(3)}<small>/L</small>${trendBadge}` 
                : (f.dispo ? '<span class="price-unreported">Non comunicato</span>' : '<span class="price-out">A secco</span>');

            return `
                <div class="fuel-card-modern ${!f.prezzo ? 'fuel-no-price' : ''}">
                    <div class="fuel-card-top">
                        <div class="fuel-name-row">
                            <span class="fuel-indicator-dot ${f.dot}"></span>
                            <span>${f.nome}</span>
                        </div>
                        <span class="fuel-avail-badge ${dispoClass}">${dispoText}</span>
                    </div>
                    <div class="fuel-price-large">${prezzoFormatted}</div>
                </div>
            `;
        }).join('');
    },

    renderEvConnectors(d) {
        const grid = document.getElementById('fuelGrid');
        if (!grid) return;

        const rawConnectors = Array.isArray(d.connettori) && d.connettori.length > 0
            ? d.connettori
            : [{
                tipo: 'Presa EV',
                kw: d.potenza_max_kw || null,
                corrente: Number(d.potenza_max_kw) >= 50 ? 'DC' : 'AC',
                count: d.punti_ricarica || 1
            }];

        const isClosed = d.stato === 'chiuso';
        grid.innerHTML = rawConnectors.map((c) => {
            const kw = Number(c.kw ?? c.potenza_kw);
            const hasKw = Number.isFinite(kw) && kw > 0;
            const qty = Number(c.count ?? c.quantita) || 1;
            const corrente = c.corrente
                ? String(c.corrente).toUpperCase()
                : (hasKw && kw >= 50 ? 'DC' : 'AC');
            const label = this.escapeHtml(c.tipo || 'Connettore EV');
            const tierBadge = hasKw
                ? (kw >= 150 ? 'Ultra-Fast' : (kw >= 50 ? 'Fast DC' : 'Standard AC'))
                : 'Standard';
            const badgeClass = isClosed ? 'avail-no' : 'avail-ok';
            const badgeText = isClosed ? 'Non attiva' : `${qty}x ${tierBadge}`;
            const powerText = hasKw
                ? `${Math.round(kw)}<small> kW</small>`
                : '<span class="price-unreported">Potenza n.d.</span>';

            return `
                <div class="fuel-card-modern ${!hasKw ? 'fuel-no-price' : ''}">
                    <div class="fuel-card-top">
                        <div class="fuel-name-row">
                            <span class="fuel-indicator-dot dot-elettrico"></span>
                            <span>${label}</span>
                        </div>
                        <span class="fuel-avail-badge ${badgeClass}">${badgeText}</span>
                    </div>
                    <div class="fuel-price-large">${powerText}</div>
                    <div class="ev-connector-meta">Corrente ${this.escapeHtml(corrente)}</div>
                </div>
            `;
        }).join('');
    },

    // Auto-adattamento Light/Dark Mode (Sensore di sistema o Orario 19:30-07:00)
    initAutoTheme() {
        const saved = localStorage.getItem('fuelmap_theme');
        let shouldBeDark = false;

        if (saved) {
            shouldBeDark = saved === 'dark';
        } else {
            // Rileva sensore tema scuro telefono/sistema
            const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
            
            // Rileva orario notturno (tra le 19:30 e le 07:00)
            const now = new Date();
            const hour = now.getHours() + (now.getMinutes() / 60);
            const isNightTime = hour >= 19.5 || hour < 7.0;

            shouldBeDark = prefersDark || isNightTime;
        }

        if (shouldBeDark) {
            document.body.classList.add('dark-theme');
            const chkTheme = document.getElementById('chkToolTheme');
            if (chkTheme) chkTheme.checked = true;
            FuelMap.isDarkMode = true;
            FuelMap.updateBaseLayer();
        }

        // Ascolta variazioni del tema del telefono in tempo reale
        if (window.matchMedia) {
            window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
                if (!localStorage.getItem('fuelmap_theme')) {
                    const isDark = e.matches;
                    document.body.classList.toggle('dark-theme', isDark);
                    const chkTheme = document.getElementById('chkToolTheme');
                    if (chkTheme) chkTheme.checked = isDark;
                    if (FuelMap.isDarkMode !== isDark) {
                        FuelMap.isDarkMode = isDark;
                        FuelMap.updateBaseLayer();
                    }
                }
            });
        }
    },

    // Generatore Grafico SVG Andamento Prezzi Reali dal Database (storico_prezzi)
    async renderWeeklyChart(d) {
        const container = document.getElementById('chartSvgWrap');
        const summary = document.getElementById('chartTrendSummary');
        const daysRow = document.querySelector('.weekly-days-row');
        const { fuel: chartFuel, price: currentPrice } = this.getStationPriceInfo(d);

        if (currentPrice === null || currentPrice <= 0) {
            document.getElementById('chartSection').classList.add('hidden');
            return;
        }
        document.getElementById('chartSection').classList.remove('hidden');

        try {
            const data = await API.getStoricoDistributore(d.id);
            let prices = [];
            let days = [];

            if (data.storico && data.storico.length >= 2) {
                // Estrai i prezzi storici reali coerenti col carburante selezionato
                prices = data.storico.map(r => {
                    const raw = (chartFuel && r[`prezzo_${chartFuel}`]) ||
                        r.prezzo_benzina ||
                        r.prezzo_diesel ||
                        r.prezzo_gpl ||
                        r.prezzo_metano ||
                        currentPrice;
                    const parsed = Number.parseFloat(raw);
                    return Number.isFinite(parsed) && parsed > 0 ? parsed : currentPrice;
                });
                days = data.storico.map(r => {
                    const dt = new Date(r.data && !r.data.includes('T') ? r.data + 'T12:00:00' : r.data);
                    const name = dt.toLocaleDateString('it-IT', { weekday: 'short' }).replace('.', '');
                    return name.charAt(0).toUpperCase() + name.slice(1);
                });
            } else {
                prices = [currentPrice, currentPrice];
                days = ['Ieri', 'Oggi'];
            }

            // Aggiorna le etichette dei giorni
            if (daysRow && days.length > 0) {
                daysRow.innerHTML = days.map(day => `<span>${day}</span>`).join('');
            }

            const min = Math.min(...prices) - 0.003;
            const max = Math.max(...prices) + 0.003;
            const range = max - min || 1;
            
            const w = 320;
            const h = 60;
            
            const points = prices.map((p, i) => {
                const x = (i / (prices.length - 1)) * (w - 20) + 10;
                const y = h - ((p - min) / range) * (h - 20) - 10;
                return `${x},${y}`;
            });

            const polylinePoints = points.join(' ');
            const diff = prices[prices.length - 1] - prices[0];
            const isDecreasing = diff <= 0;
            const strokeColor = isDecreasing ? '#10B981' : '#EF4444';
            const fillColor = isDecreasing ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)';

            if (Math.abs(diff) < 0.002) {
                summary.textContent = '➡️ Stabile questa settimana';
                summary.style.color = '#6B7280';
            } else {
                summary.textContent = isDecreasing 
                    ? `📉 In discesa (${(diff * 100).toFixed(1)} cent)` 
                    : `📈 In rialzo (+${(diff * 100).toFixed(1)} cent)`;
                summary.style.color = strokeColor;
            }

            const svgHtml = `
                <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="width:100%; height:100%;">
                    <polygon points="10,${h} ${polylinePoints} ${w - 10},${h}" fill="${fillColor}" />
                    <polyline points="${polylinePoints}" fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
                    ${points.map((pt, idx) => {
                        const [cx, cy] = pt.split(',');
                        const val = prices[idx].toFixed(3);
                        return `
                            <g class="chart-point-group">
                                <circle cx="${cx}" cy="${cy}" r="3.5" fill="#FFFFFF" stroke="${strokeColor}" stroke-width="2" />
                            </g>
                        `;
                    }).join('')}
                </svg>
            `;
            container.innerHTML = svgHtml;

        } catch (err) {
            console.warn('Errore recupero storico prezzi:', err);
        }
    },

    updateSavingsBadge() {
        if (!this.currentDistributore) {
            document.getElementById('savingsSection').classList.add('hidden');
            return;
        }

        const d = this.currentDistributore;
        const { fuel, price } = this.getStationPriceInfo(d);
        const avgPrice = (fuel && this.averagePricesByFuel[fuel]) || this.currentAveragePrice;

        if (!avgPrice || price === null || price <= 0) {
            document.getElementById('savingsSection').classList.add('hidden');
            return;
        }
        document.getElementById('savingsSection').classList.remove('hidden');

        const diffPerLiter = avgPrice - price;
        const totalSaved = diffPerLiter * this.selectedTankLiters;

        const badgeEl = document.getElementById('savingsAmountBadge');
        if (totalSaved > 0.3) {
            badgeEl.textContent = `Risparmi ~ €${totalSaved.toFixed(2)}`;
            badgeEl.style.color = '#047857';
            badgeEl.style.background = '#ECFDF5';
        } else if (totalSaved < -0.3) {
            badgeEl.textContent = `+ €${Math.abs(totalSaved).toFixed(2)} vs media`;
            badgeEl.style.color = '#B91C1C';
            badgeEl.style.background = '#FEF2F2';
        } else {
            badgeEl.textContent = 'In linea con la media';
            badgeEl.style.color = '#4B5563';
            badgeEl.style.background = '#F3F4F6';
        }
    },

    // Condivisione Rapida (Web Share API / WhatsApp / Appunti)
    async shareCurrentStation() {
        if (!this.currentDistributore) return;

        const d = this.currentDistributore;
        const isEv = d.tipo === 'ev';
        const bandiera = isEv ? (d.operatore || 'Operatore EV') : (d.bandiera || 'Distributore');
        const nomeLabel = d.nome && d.nome !== bandiera ? ` (${d.nome})` : '';

        let shareData;
        if (isEv) {
            const kwText = d.potenza_max_kw ? `${Math.round(d.potenza_max_kw)} kW max` : 'Ricarica EV';
            const connectorsText = Array.isArray(d.connettori) && d.connettori.length
                ? d.connettori.map(c => {
                    const qty = c.count ?? c.quantita ?? 1;
                    const kw = c.kw ?? c.potenza_kw;
                    return `${qty}x ${c.tipo}${kw ? ` (${Math.round(kw)} kW)` : ''}`;
                }).join(', ')
                : kwText;
            const shareUrl = `https://fuel-map-it.onrender.com/?ev=${encodeURIComponent(d.id)}`;
            shareData = {
                title: `${bandiera} — Colonnina EV su Fuel Map Italia`,
                text: `⚡ ${bandiera}${nomeLabel}\n📍 ${d.indirizzo || d.comune || 'Italia'}\n🔌 ${connectorsText}\nApri la scheda e naviga con Fuel Map Italia:`,
                url: shareUrl
            };
        } else {
            const infoPrezzi = [
                d.prezzo_benzina ? `Benzina: € ${parseFloat(d.prezzo_benzina).toFixed(3)}` : '',
                d.prezzo_diesel  ? `Diesel: € ${parseFloat(d.prezzo_diesel).toFixed(3)}` : '',
                d.prezzo_gpl     ? `GPL: € ${parseFloat(d.prezzo_gpl).toFixed(3)}` : '',
                d.prezzo_metano  ? `Metano: € ${parseFloat(d.prezzo_metano).toFixed(3)}` : ''
            ].filter(Boolean).join(' | ');

            const shareUrl = `https://fuel-map-it.onrender.com/?station=${encodeURIComponent(d.id)}`;
            shareData = {
                title: `${bandiera} — Prezzi Carburante su Fuel Map Italia`,
                text: `⛽ ${bandiera}${nomeLabel}\n📍 ${d.indirizzo || d.comune || 'Italia'}\n💰 ${infoPrezzi || 'Prezzi aggiornati oggi'}\nApri la scheda e naviga con Fuel Map Italia:`,
                url: shareUrl
            };
        }

        if (navigator.share) {
            try {
                await navigator.share(shareData);
            } catch (err) {
                // Utente ha annullato condivisione
            }
        } else {
            // Fallback: copia negli appunti
            const textToCopy = `${shareData.text}\n${shareData.url}`;
            navigator.clipboard.writeText(textToCopy).then(() => {
                this.showToast('✅ Dettagli e link Fuel Map copiati!');
            }).catch(() => {
                this.showToast('❌ Impossibile copiare il link');
            });
        }
    },

    renderQueue(livello) {
        const labelEl = document.getElementById('queueStatusText');
        const bars = document.querySelectorAll('.step-bar');
        
        const labels = ['Zero attesa', 'Scorrevole (~5 min)', 'Moderata (~10 min)', 'Lunga (>15 min)'];
        const colors = ['active-green', 'active-amber', 'active-red'];

        labelEl.textContent = labels[livello] || 'Normale';
        labelEl.style.color = livello === 0 ? '#059669' : (livello === 1 ? '#D97706' : '#DC2626');

        bars.forEach((bar, idx) => {
            bar.className = 'step-bar'; 
            if (idx < livello) {
                bar.classList.add(colors[Math.min(livello - 1, 2)]);
            }
        });
    },

    updateSubmitButtonState() {
        const hasSelection = this.currentReportState.stato !== null || 
            this.currentReportState.benzina_esaurita || 
            this.currentReportState.diesel_esaurito || 
            this.currentReportState.coda !== null ||
            this.selectedPhotoFile !== null;

        const btn = document.getElementById('btnSubmitReport');
        btn.disabled = !hasSelection;
        btn.classList.toggle('disabled', !hasSelection);
    },

    resetReportForm() {
        this.currentReportState = {
            stato: null,
            benzina_esaurita: false,
            diesel_esaurito: false,
            coda: null
        };
        this.selectedPhotoFile = null;

        document.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('selected'));
        document.querySelectorAll('.tag-chip').forEach(c => c.classList.remove('selected'));
        document.getElementById('inputPhoto').value = '';
        document.getElementById('photoPreviewWrap').classList.add('hidden');
        document.getElementById('btnTriggerPhoto').classList.remove('hidden');
        
        this.updateSubmitButtonState();
    },

    async submitFullReport() {
        if (!this.currentDistributore) return;

        const btn = document.getElementById('btnSubmitReport');
        btn.disabled = true;
        btn.textContent = 'Invio in corso...';

        try {
            // Invio stato principale (aperto/chiuso o altro)
            let tipoSegnalazione = 'stato';
            let dettagli = {};

            if (this.currentReportState.stato) {
                tipoSegnalazione = 'stato';
                dettagli.stato = this.currentReportState.stato;
            } else if (this.currentReportState.benzina_esaurita) {
                tipoSegnalazione = 'carburante_esaurito';
                dettagli.carburante = 'benzina';
            } else if (this.currentReportState.diesel_esaurito) {
                tipoSegnalazione = 'carburante_esaurito';
                dettagli.carburante = 'diesel';
            } else if (this.currentReportState.coda !== null) {
                tipoSegnalazione = 'coda';
                dettagli.livello = this.currentReportState.coda;
            } else if (this.selectedPhotoFile) {
                tipoSegnalazione = 'foto';
            }

            // Includiamo tutti i dettagli opzionali nel payload
            if (this.currentReportState.coda !== null) dettagli.livello = this.currentReportState.coda;
            if (this.currentReportState.benzina_esaurita) dettagli.benzina_esaurita = true;
            if (this.currentReportState.diesel_esaurito) dettagli.diesel_esaurito = true;

            if (this.currentDistributore.tipo === 'ev') {
                await API.inviaSegnalazioneColonnina({
                    colonnina_id: this.currentDistributore.id,
                    tipo_segnalazione: tipoSegnalazione === 'carburante_esaurito' ? 'stato' : tipoSegnalazione,
                    dettagli,
                    lat_utente: FuelMap.userLat,
                    lon_utente: FuelMap.userLon
                }, this.selectedPhotoFile);
            } else {
                await API.inviaSegnalazione({
                    distributore_id: this.currentDistributore.id,
                    tipo_segnalazione: tipoSegnalazione,
                    dettagli,
                    lat_utente: FuelMap.userLat,
                    lon_utente: FuelMap.userLon
                }, this.selectedPhotoFile);
            }

            // Vibrazione aptica su cellulare se supportata
            if (navigator.vibrate) navigator.vibrate([40, 60, 40]);

            this.showToast('✅ Segnalazione registrata con successo!');
            this.resetReportForm();
            
            // Ricarica la scheda e la mappa
            setTimeout(() => {
                const { lat, lon, radius } = FuelMap.getCenterAndRadius();
                this.loadDistributori(lat, lon, radius);
            }, 800);

        } catch (err) {
            this.showToast(`❌ ${err.message}`);
        } finally {
            btn.textContent = 'Conferma Segnalazione';
            this.updateSubmitButtonState();
        }
    },

    // ============================================
    // Radar Notifiche di Prossimità & Prezzi Top
    // ============================================
    initNotifications() {
        const savedRadar = localStorage.getItem('fuelmap_radar_notif');
        if (savedRadar === 'true' && 'Notification' in window && Notification.permission === 'granted') {
            this.setRadarState(true, false);
        }

        // Ascolto apertura stazione da tap su notifica Service Worker
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.addEventListener('message', (event) => {
                if (event.data && event.data.type === 'OPEN_STATION_FROM_NOTIFICATION') {
                    this.openStationById(event.data.stationId);
                }
            });
        }
    },

    async toggleRadarNotifications() {
        if (!('Notification' in window)) {
            this.showToast('⚠️ Il tuo browser non supporta le notifiche di sistema');
            return;
        }

        if (Notification.permission === 'denied') {
            this.showToast('⚠️ Notifiche bloccate nel browser. Abilitale nei permessi del sito.');
            return;
        }

        if (Notification.permission === 'default') {
            try {
                const perm = await Notification.requestPermission();
                if (perm === 'granted') {
                    this.setRadarState(true, true);
                    this.showToast('🔔 Radar Prezzi attivo! Ti avviseremo quando passi vicino a offerte top.');
                    this.sendTestNotification();
                } else {
                    this.showToast('Notifiche non abilitate');
                }
            } catch (err) {
                console.warn('Errore richiesta permessi notifiche:', err);
            }
            return;
        }

        // Se già granted, fai toggle ON / OFF
        const newState = !this.isRadarActive;
        this.setRadarState(newState, true);
        this.showToast(newState 
            ? '🔔 Radar attivo! Ti avviseremo se passi vicino a prezzi top.' 
            : '🔕 Radar Notifiche disattivato');
    },

    setRadarState(active, persist = true) {
        this.isRadarActive = active;
        if (persist) {
            localStorage.setItem('fuelmap_radar_notif', active ? 'true' : 'false');
        }

        const dot = document.getElementById('toolsActiveDot');
        const chk = document.getElementById('chkToolRadar');
        if (dot) dot.classList.toggle('hidden', !active);
        if (chk) chk.checked = active;

        if (active) {
            this.startLocationWatch();
        } else {
            this.stopLocationWatch();
        }
    },

    startLocationWatch() {
        if (!navigator.geolocation || this.radarWatchId !== null) return;
        this.radarWatchId = navigator.geolocation.watchPosition(
            (pos) => {
                const { latitude, longitude } = pos.coords;
                FuelMap.setUserPosition(latitude, longitude);
                // Se abbiamo distributori caricati, verifica la prossimità in movimento
                if (this.currentDistributoriCache && this.currentDistributoriCache.length > 0) {
                    this.checkProximityPriceDeals(this.currentDistributoriCache);
                }
            },
            (err) => console.warn('Errore watchPosition:', err.message),
            { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
        );
    },

    stopLocationWatch() {
        if (this.radarWatchId !== null && navigator.geolocation) {
            navigator.geolocation.clearWatch(this.radarWatchId);
            this.radarWatchId = null;
        }
    },

    sendTestNotification() {
        const title = '⛽ Fuel Map — Radar Prezzi Attivo';
        const options = {
            body: 'Riceverai un avviso quando sarai vicino a un distributore con i prezzi più bassi della zona!',
            icon: '/icon.svg',
            badge: '/icon.svg',
            tag: 'radar-welcome'
        };
        DynamicIsland.showStatus('Radar Prezzi Attivo 🔔', '⛽', 4000);

        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.ready.then(reg => reg.showNotification(title, options));
        } else {
            try { new Notification(title, options); } catch (e) {}
        }
    },

    checkProximityPriceDeals(stations) {
        if (!this.isRadarActive || !('Notification' in window) || Notification.permission !== 'granted') return;
        if (!FuelMap.userLat || !FuelMap.userLon || !stations || stations.length === 0) return;

        // Salva in cache per watchPosition in mobilità
        this.currentDistributoriCache = stations;

        // Cooldown globale: almeno 15 minuti tra due notifiche qualsiasi
        const now = Date.now();
        if (now - this.lastGlobalNotificationTime < 15 * 60 * 1000) return;

        // Carica cache storico notifiche da localStorage
        let notifCache = {};
        try {
            notifCache = JSON.parse(localStorage.getItem('fuelmap_notif_history') || '{}');
        } catch (e) {
            notifCache = {};
        }

        const userLatLng = L.latLng(FuelMap.userLat, FuelMap.userLon);

        for (const s of stations) {
            if (s.stato === 'chiuso') continue;

            const stLatLng = L.latLng(s.lat, s.lon);
            const distM = userLatLng.distanceTo(stLatLng);

            // Considera impianti entro 1.5 km (1500 metri)
            if (distM <= 1500) {
                const lastNotif = notifCache[s.id];
                // Non ripetere la notifica per la stessa stazione per 6 ore
                if (lastNotif && (now - lastNotif < 6 * 60 * 60 * 1000)) {
                    continue;
                }

                // Criterio "Ottimo Prezzo":
                // 1. È il distributore con la corona (il più economico assoluto della zona)
                // 2. Oppure ha un prezzo almeno 0.020 €/L inferiore alla media di zona
                const isCheapest = (s.id === this.cheapestStationId);
                const pBenz = parseFloat(s.prezzo_benzina);
                const pDies = parseFloat(s.prezzo_diesel);
                let isDeal = isCheapest;

                if (!isDeal && this.currentAveragePrice) {
                    if (!isNaN(pBenz) && (pBenz - this.currentAveragePrice <= -0.020)) isDeal = true;
                    if (!isNaN(pDies) && (pDies - this.currentAveragePrice <= -0.020)) isDeal = true;
                }

                if (isDeal) {
                    notifCache[s.id] = now;
                    localStorage.setItem('fuelmap_notif_history', JSON.stringify(notifCache));
                    this.lastGlobalNotificationTime = now;
                    this.sendProximityNotification(s, distM, isCheapest);
                    break; // Invia solo 1 notifica per volta
                }
            }
        }
    },

    sendProximityNotification(stazione, distM, isCheapest = false) {
        const distKmText = distM < 1000 ? `${Math.round(distM)}m` : `${(distM / 1000).toFixed(1)}km`;
        const carbPref = this.activeFilters.carburante || 'benzina';
        let prezzo = stazione[`prezzo_${carbPref}`] || stazione.prezzo_benzina || stazione.prezzo_diesel;
        let carbLabel = carbPref.toUpperCase();
        if (!prezzo) {
            prezzo = stazione.prezzo_diesel || stazione.prezzo_benzina;
            carbLabel = stazione.prezzo_diesel ? 'DIESEL' : 'BENZINA';
        }

        const formattedPrice = prezzo ? `a € ${parseFloat(prezzo).toFixed(3)}/L` : 'con prezzi convenienti';
        const brand = stazione.bandiera || stazione.nome || 'Distributore';

        const title = `⛽ Pompa super economica a ${distKmText}!`;
        const body = `${brand}: ${carbLabel} ${formattedPrice}. ${isCheapest ? '👑 Il miglior prezzo dell\'area!' : '📉 Notevolmente sotto la media di zona!'}`;

        const options = {
            body,
            icon: '/icon.svg',
            badge: '/icon.svg',
            tag: `deal-${stazione.id}`,
            vibrate: [200, 100, 200],
            data: {
                stationId: stazione.id,
                lat: stazione.lat,
                lon: stazione.lon,
                url: `/?station=${stazione.id}`
            }
        };

        // Espandi la Dynamic Island in tempo reale sullo schermo
        DynamicIsland.showDeal(stazione, distKmText, isCheapest);

        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.ready.then(reg => {
                reg.showNotification(title, options);
            });
        } else {
            try {
                new Notification(title, options);
            } catch (e) {
                console.warn('Errore notifica diretta:', e);
            }
        }
    },

    async openStationById(stationId, tipo = 'fuel') {
        try {
            const isEv = tipo === 'ev';
            const raw = isEv
                ? await API.getColonnina(stationId)
                : await API.getDistributore(stationId);
            if (raw) {
                const d = isEv ? { ...raw, tipo: 'ev' } : raw;
                if (isEv) {
                    this.activeFilters.carburante = 'elettrico';
                    this.syncFilterControls({ syncRouteFuel: true });
                }
                this.currentLat = d.lat;
                this.currentLon = d.lon;
                FuelMap.flyTo(d.lat, d.lon, 16);
                if (!this.isRouteModeActive) {
                    this.loadDistributori(d.lat, d.lon);
                }
                this.openSheet(d, !isEv && d.id === this.cheapestStationId);
            }
        } catch (err) {
            console.warn('Impossibile aprire stazione da notifica/link:', err);
            if (this.hasDeepLinkStation) {
                this.loadDefault();
            }
        }
    },

    // ============================================
    // Gestione Distributori Preferiti ⭐
    // ============================================
    loadFavorites() {
        try {
            const raw = localStorage.getItem('fuelmap_favorites');
            this.favorites = raw ? JSON.parse(raw) : [];
        } catch (e) {
            this.favorites = [];
        }
    },

    saveFavorites() {
        try {
            localStorage.setItem('fuelmap_favorites', JSON.stringify(this.favorites));
        } catch (e) {
            console.warn('Errore salvataggio preferiti:', e);
        }
        this.updateFavoritesBadge();
    },

    updateFavoritesBadge() {
        const count = this.favorites.length;
        const lbl = document.getElementById('lblToolsFavCount');
        if (lbl) {
            lbl.textContent = `${count} stazion${count === 1 ? 'e salvata' : 'i salvate'}`;
        }
    },

    isFavorite(id, tipo = 'fuel') {
        if (!id) return false;
        const targetType = tipo === 'ev' ? 'ev' : 'fuel';
        return this.favorites.some((f) => {
            const favType = f.tipo === 'ev' ? 'ev' : 'fuel';
            return String(f.id) === String(id) && favType === targetType;
        });
    },

    toggleFavoriteCurrentStation() {
        if (!this.currentDistributore) return;
        const d = this.currentDistributore;
        const tipo = d.tipo === 'ev' ? 'ev' : 'fuel';
        const exists = this.isFavorite(d.id, tipo);

        if (exists) {
            this.favorites = this.favorites.filter((f) => {
                const favType = f.tipo === 'ev' ? 'ev' : 'fuel';
                return !(String(f.id) === String(d.id) && favType === tipo);
            });
            this.showToast(tipo === 'ev' ? 'Colonnina EV rimossa dai preferiti' : 'Distributore rimosso dai preferiti');
        } else {
            this.favorites.unshift({
                id: d.id,
                tipo,
                nome: d.nome || (tipo === 'ev' ? d.operatore : d.bandiera) || (tipo === 'ev' ? 'Colonnina EV' : 'Distributore'),
                bandiera: d.bandiera,
                operatore: d.operatore,
                potenza_max_kw: d.potenza_max_kw,
                indirizzo: d.indirizzo ? `${d.indirizzo}, ${d.comune || ''}` : (d.comune || ''),
                lat: d.lat,
                lon: d.lon,
                prezzo_benzina: d.prezzo_benzina,
                prezzo_diesel: d.prezzo_diesel,
                autostradale: d.autostradale
            });
            this.showToast('⭐ Aggiunto ai tuoi Preferiti!');
            if (navigator.vibrate) navigator.vibrate(50);
        }

        this.saveFavorites();

        // Aggiorna stato bottone
        const btnFav = document.getElementById('btnFavoriteStation');
        if (btnFav) {
            const nowFav = !exists;
            btnFav.classList.toggle('active', nowFav);
            const spanText = btnFav.querySelector('span');
            if (spanText) spanText.textContent = nowFav ? 'Salvato' : 'Salva';
        }
    },

    openFavoritesModal() {
        const modal = document.getElementById('favoritesModalCard');
        if (!modal) return;
        this.renderFavoritesList();
        modal.classList.remove('hidden');
    },

    renderFavoritesList() {
        const container = document.getElementById('favoritesListBody');
        if (!container) return;

        if (this.favorites.length === 0) {
            container.innerHTML = `
                <div class="fav-empty-state">
                    <span class="fav-empty-icon">⭐</span>
                    <span class="fav-empty-text">Non hai ancora salvato distributori o colonnine EV.<br>Tocca <b>Salva</b> nella scheda per ritrovarli subito qui!</span>
                </div>
            `;
            return;
        }

        container.innerHTML = this.favorites.map(f => {
            const favType = f.tipo === 'ev' ? 'ev' : 'fuel';
            let distText = '';
            if (FuelMap.userLat && FuelMap.userLon) {
                const uPos = L.latLng(FuelMap.userLat, FuelMap.userLon);
                const stPos = L.latLng(f.lat, f.lon);
                const dM = uPos.distanceTo(stPos);
                distText = dM < 1000 ? ` • 📍 ${Math.round(dM)}m` : ` • 📍 ${(dM / 1000).toFixed(1)}km`;
            }

            let badgeSummary = 'Prezzi al distributore';
            if (favType === 'ev') {
                const kw = Number(f.potenza_max_kw);
                badgeSummary = Number.isFinite(kw) && kw > 0
                    ? `⚡ ${Math.round(kw)} kW`
                    : (f.operatore || 'Ricarica EV');
            } else {
                const pBenz = f.prezzo_benzina ? `B: €${parseFloat(f.prezzo_benzina).toFixed(3)}` : '';
                const pDies = f.prezzo_diesel ? `D: €${parseFloat(f.prezzo_diesel).toFixed(3)}` : '';
                badgeSummary = [pBenz, pDies].filter(Boolean).join(' | ') || 'Prezzi al distributore';
            }

            const safeId = this.escapeHtml(f.id);
            const safeType = this.escapeHtml(favType);
            const safeNome = this.escapeHtml(f.nome);
            const safeIndirizzo = this.escapeHtml(f.indirizzo || 'Italia');
            const safeBadge = this.escapeHtml(badgeSummary);
            const icon = favType === 'ev' ? '⚡' : '⛽';

            return `
                <div class="fav-card" data-id="${safeId}" data-tipo="${safeType}">
                    <div class="fav-info-col" data-id="${safeId}" data-tipo="${safeType}">
                        <span class="fav-title">${icon} ${safeNome}${f.autostradale ? ' • 🛣️' : ''}</span>
                        <span class="fav-sub">${safeIndirizzo}${distText}</span>
                    </div>
                    <div class="fav-actions-col">
                        <span class="fav-price-badge" data-id="${safeId}">${safeBadge}</span>
                        <button type="button" class="btn-remove-fav" data-id="${safeId}" data-tipo="${safeType}" title="Rimuovi dai preferiti">✕</button>
                    </div>
                </div>
            `;
        }).join('');

        // Event listener click sulle card per aprire il distributore o la colonnina
        container.querySelectorAll('.fav-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target.closest('.btn-remove-fav')) return;
                const id = card.dataset.id;
                const tipo = card.dataset.tipo === 'ev' ? 'ev' : 'fuel';
                document.getElementById('favoritesModalCard').classList.add('hidden');
                this.openStationById(id, tipo);
            });
        });

        // Event listener rimuovi
        container.querySelectorAll('.btn-remove-fav').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.dataset.id;
                const tipo = btn.dataset.tipo === 'ev' ? 'ev' : 'fuel';
                this.favorites = this.favorites.filter((f) => {
                    const favType = f.tipo === 'ev' ? 'ev' : 'fuel';
                    return !(String(f.id) === String(id) && favType === tipo);
                });
                this.saveFavorites();
                this.renderFavoritesList();
                // Se la stazione rimossa è quella aperta nel sheet, aggiorna il tasto
                const currentType = this.currentDistributore?.tipo === 'ev' ? 'ev' : 'fuel';
                if (this.currentDistributore && String(this.currentDistributore.id) === String(id) && currentType === tipo) {
                    const btnFav = document.getElementById('btnFavoriteStation');
                    if (btnFav) {
                        btnFav.classList.remove('active');
                        const span = btnFav.querySelector('span');
                        if (span) span.textContent = 'Salva';
                    }
                }
            });
        });
    },

    escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    // --- Onboarding Tutorial Primo Avvio ---
    onboardingSlides: [
        {
            icon: '⛽',
            title: 'Prezzi Ufficiali in Tempo Reale',
            desc: 'Esplora oltre 23.800 distributori in tutta Italia con prezzi certificati MIMIT aggiornati ogni mattina alle 08:35.'
        },
        {
            icon: '🚗',
            title: 'Pit-Stop Planner & Radar Prezzi',
            desc: 'Pianifica le soste più economiche lungo i tuoi viaggi (A ➔ B) e attiva il Radar per ricevere un avviso vicino alle pompe top.'
        },
        {
            icon: '📈',
            title: 'Storico 7 Giorni & Risparmio',
            desc: 'Controlla il grafico settimanale di ogni stazione, calcola quanto risparmi sul pieno e salva i tuoi distributori preferiti.'
        },
        {
            icon: '👥',
            title: 'Segnalazioni della Community',
            desc: 'Aiuta gli altri automobilisti segnalando code, chiusure o allegando foto dal vivo — zero registrazioni richieste!'
        }
    ],
    onboardingStep: 0,

    initOnboarding() {
        const overlay = document.getElementById('onboardingOverlay');
        const btnNext = document.getElementById('btnNextOnboarding');
        const btnPrev = document.getElementById('btnPrevOnboarding');
        const btnSkip = document.getElementById('btnSkipOnboarding');
        if (!overlay || !btnNext || !btnPrev || !btnSkip) return;

        btnNext.addEventListener('click', () => {
            if (this.onboardingStep < this.onboardingSlides.length - 1) {
                this.onboardingStep++;
                this.renderOnboardingSlide();
            } else {
                this.closeOnboarding();
            }
        });

        btnPrev.addEventListener('click', () => {
            if (this.onboardingStep > 0) {
                this.onboardingStep--;
                this.renderOnboardingSlide();
            }
        });

        btnSkip.addEventListener('click', () => this.closeOnboarding());

        if (!this.hasDeepLinkStation && localStorage.getItem('fuelmap_onboarding_done') !== 'true') {
            this.openOnboarding(false);
        }
    },

    openOnboarding(forceReplay = false) {
        const overlay = document.getElementById('onboardingOverlay');
        if (!overlay) return;
        this.onboardingStep = 0;
        this.renderOnboardingSlide();
        overlay.classList.remove('hidden');
        if (forceReplay) {
            localStorage.setItem('fuelmap_onboarding_done', 'true');
        }
    },

    renderOnboardingSlide() {
        const slide = this.onboardingSlides[this.onboardingStep];
        const iconEl = document.getElementById('onboardingIcon');
        const titleEl = document.getElementById('onboardingTitle');
        const descEl = document.getElementById('onboardingDesc');
        const dotsEl = document.getElementById('onboardingDots');
        const btnPrev = document.getElementById('btnPrevOnboarding');
        const btnNext = document.getElementById('btnNextOnboarding');

        if (iconEl) iconEl.textContent = slide.icon;
        if (titleEl) titleEl.textContent = slide.title;
        if (descEl) descEl.textContent = slide.desc;

        if (dotsEl) {
            dotsEl.innerHTML = this.onboardingSlides
                .map((_, idx) => `<span class="onboarding-dot ${idx === this.onboardingStep ? 'active' : ''}"></span>`)
                .join('');
        }

        if (btnPrev) btnPrev.classList.toggle('hidden', this.onboardingStep === 0);
        if (btnNext) {
            btnNext.textContent = this.onboardingStep === this.onboardingSlides.length - 1 ? 'Inizia! 🚀' : 'Avanti ➔';
        }
    },

    closeOnboarding() {
        const overlay = document.getElementById('onboardingOverlay');
        if (overlay) overlay.classList.add('hidden');
        localStorage.setItem('fuelmap_onboarding_done', 'true');
    },

    // --- Utilità ---
    updatePill(text, showDot = true) {
        DynamicIsland.showStatus(text, showDot ? '🔍' : '📍', 3200);
        const pill = document.getElementById('statusPill');
        if (pill) {
            pill.classList.remove('hidden');
            pill.querySelector('.pill-text').textContent = text;
            pill.querySelector('.pill-dot').style.display = showDot ? '' : 'none';
        }
    },

    showToast(text) {
        const toast = document.getElementById('toast');
        toast.textContent = text;
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 2500);
    },

    timeAgo(date) {
        const seconds = Math.floor((new Date() - date) / 1000);
        if (seconds < 60) return 'Ora';
        if (seconds < 3600) return `${Math.floor(seconds / 60)} min fa`;
        if (seconds < 86400) return `${Math.floor(seconds / 3600)} ore fa`;
        return `${Math.floor(seconds / 86400)} giorni fa`;
    }
};

// --- Avvio ed esposizione globale ---
window.App = App;
document.addEventListener('DOMContentLoaded', () => App.init());
