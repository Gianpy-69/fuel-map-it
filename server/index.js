// ============================================
// Fuel Map Italia — Entry Point Server
// ============================================
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');
require('dotenv').config();

const distributoriRoutes = require('./routes/distributori');
const colonnineRoutes = require('./routes/colonnine');
const segnalazioniRoutes = require('./routes/segnalazioni');
const { initScheduler } = require('./cron/scheduler');

const app = express();
const PORT = process.env.PORT || 3000;

// Necessario dietro reverse proxy (Render) affinché express-rate-limit identifichi gli IP reali
app.set('trust proxy', 1);

// Security Headers con Helmet (Configurato per Leaflet, OpenFreeMap, Analytics, CDN e Capacitor)
app.use(helmet({
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: [
                "'self'",
                "'unsafe-inline'",
                "https://unpkg.com",
                "https://www.googletagmanager.com",
                "https://*.google-analytics.com"
            ],
            styleSrc: [
                "'self'",
                "'unsafe-inline'",
                "https://unpkg.com",
                "https://fonts.googleapis.com"
            ],
            fontSrc: [
                "'self'",
                "https://fonts.gstatic.com",
                "https://tiles.openfreemap.org"
            ],
            imgSrc: [
                "'self'",
                "data:",
                "blob:",
                "https://tiles.openfreemap.org",
                "https://server.arcgisonline.com",
                "https://services.arcgisonline.com",
                "https://unpkg.com",
                "https://www.google-analytics.com",
                "https://*.google-analytics.com",
                "https://*.analytics.google.com",
                "https://*.googletagmanager.com",
                "https://*.google.com",
                "https://encrypted-tbn0.gstatic.com",
                "https://images.unsplash.com",
                "https://investiuser.blob.core.windows.net",
                "https://www.shell.it"
            ],
            connectSrc: [
                "'self'",
                "https://unpkg.com",
                "https://fonts.googleapis.com",
                "https://fonts.gstatic.com",
                "https://photon.komoot.io",
                "https://nominatim.openstreetmap.org",
                "https://tiles.openfreemap.org",
                "https://server.arcgisonline.com",
                "https://services.arcgisonline.com",
                "https://router.project-osrm.org",
                "https://fuel-map-it.onrender.com",
                "https://*.google-analytics.com",
                "https://*.analytics.google.com",
                "https://*.googletagmanager.com",
                "https://*.google.com",
                "capacitor://localhost",
                "ionic://localhost",
                "https://localhost"
            ],
            workerSrc: ["'self'", "blob:"],
            upgradeInsecureRequests: null
        }
    },
    crossOriginEmbedderPolicy: false
}));

// Middleware globali
app.use(cors({
    origin: [
        /^https?:\/\/localhost(:\d+)?$/,
        /^https?:\/\/fuel-map-it\.onrender\.com$/,
        'capacitor://localhost',
        'ionic://localhost'
    ],
    credentials: true
}));
app.use(express.json({ limit: '2mb' }));

// Compressione gzip/brotli per ridurre il traffico (~60-80% in meno)
app.use(compression({ threshold: 1024 }));

// File statici (frontend) — disabilita caching HTTP su sw.js per aggiornamenti immediati
app.use(express.static(path.join(__dirname, '..', 'public'), {
    setHeaders: (res, filePath) => {
        if (filePath.endsWith(`${path.sep}sw.js`) || filePath.endsWith('/sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
    }
}));

// Rotte API
app.use('/api/distributori', distributoriRoutes);
app.use('/api/colonnine', colonnineRoutes);
app.use('/api/segnalazioni', segnalazioniRoutes);

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Gestione errori JSON (es. upload multer > 5MB o formato non supportato)
app.use('/api', (err, req, res, next) => {
    if (!err) return next();

    if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ errore: 'Foto troppo grande (massimo 5 MB)' });
    }
    if (err.name === 'MulterError' || err.isUploadValidation) {
        return res.status(400).json({ errore: err.message || 'Upload non valido' });
    }

    const status = Number(err.status || err.statusCode);
    if (status >= 400 && status < 500) {
        // Errori client (es. JSON malformato): messaggio generico, nessun dettaglio interno
        return res.status(status).json({ errore: 'Richiesta non valida' });
    }

    console.error('Errore non gestito API:', err.message);
    return res.status(500).json({ errore: 'Errore interno del server' });
});

// 404 per rotte API non esistenti
app.use('/api', (req, res) => {
    res.status(404).json({ errore: 'Endpoint non trovato' });
});

// 404 personalizzata per rotte web non esistenti
app.use((req, res) => {
    res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html'));
});

// Avvio server solo se eseguito direttamente (permette import pulito nei test)
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`🚀 Server avviato su http://localhost:${PORT}`);
        // Avvia scheduler per aggiornamento automatico prezzi alle 08:35
        initScheduler();
    });
}

module.exports = app;
