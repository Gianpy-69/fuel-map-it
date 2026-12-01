BEGIN;

-- =========================================================
-- Fuel Map Italia - Colonnine Ricarica Elettrica (EV)
-- Migration: 004_colonnine_ev.sql
-- =========================================================

-- ---------------------------------------------------------
-- Allineamento constraint tipo_segnalazione su segnalazioni_utenti (aggiunta 'foto')
-- ---------------------------------------------------------
ALTER TABLE segnalazioni_utenti
    DROP CONSTRAINT IF EXISTS segnalazioni_utenti_tipo_segnalazione_check;

ALTER TABLE segnalazioni_utenti
    ADD CONSTRAINT segnalazioni_utenti_tipo_segnalazione_check
    CHECK (
        tipo_segnalazione IN (
            'stato',
            'prezzo',
            'coda',
            'carburante_esaurito',
            'riaperto',
            'posizione_errata',
            'foto'
        )
    );

-- ---------------------------------------------------------
-- Tabella principale colonnine EV (da anagrafica nazionale PUN)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS colonnine_ev (
    id                   SERIAL PRIMARY KEY,
    id_pun               VARCHAR(120) UNIQUE NOT NULL,
    nome                 VARCHAR(250) NOT NULL,
    operatore            VARCHAR(100) NOT NULL DEFAULT 'Ricarica EV',
    indirizzo            VARCHAR(300),
    comune               VARCHAR(120),
    provincia            VARCHAR(80),
    posizione            GEOGRAPHY(POINT, 4326) NOT NULL,
    potenza_max_kw       NUMERIC(6, 1) NOT NULL DEFAULT 22.0,
    fascia_potenza       VARCHAR(30) DEFAULT 'Quick',
    punti_ricarica       SMALLINT NOT NULL DEFAULT 1,
    connettori           JSONB NOT NULL DEFAULT '[]'::jsonb,
    orario_apertura      VARCHAR(120),
    autostradale         BOOLEAN NOT NULL DEFAULT false,
    stato                VARCHAR(20) NOT NULL DEFAULT 'aperto'
                         CHECK (stato IN ('aperto', 'chiuso', 'parziale', 'sconosciuto')),
    livello_coda         SMALLINT DEFAULT 0 CHECK (livello_coda BETWEEN 0 AND 3),
    conferme             INT NOT NULL DEFAULT 0,
    nascosto             BOOLEAN NOT NULL DEFAULT false,
    segnalazioni_errore  INTEGER NOT NULL DEFAULT 0,
    ultimo_aggiornamento TIMESTAMPTZ DEFAULT NOW(),
    created_at           TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_colonnine_ev_posizione
    ON colonnine_ev USING GIST (posizione);

CREATE INDEX IF NOT EXISTS idx_colonnine_ev_potenza
    ON colonnine_ev (potenza_max_kw DESC);

CREATE INDEX IF NOT EXISTS idx_colonnine_ev_comune
    ON colonnine_ev (comune, provincia);

-- ---------------------------------------------------------
-- Segnalazioni crowdsourced per colonnine EV
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS segnalazioni_colonnine (
    id                SERIAL PRIMARY KEY,
    colonnina_id      INT NOT NULL REFERENCES colonnine_ev(id) ON DELETE CASCADE,
    tipo_segnalazione VARCHAR(30) NOT NULL
                      CHECK (tipo_segnalazione IN ('stato', 'coda', 'foto', 'posizione_errata')),
    dettagli          JSONB DEFAULT '{}'::jsonb,
    session_id        VARCHAR(64),
    ip_hash           VARCHAR(64),
    posizione_utente  GEOGRAPHY(POINT, 4326),
    created_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_segnalazioni_colonnine_cid
    ON segnalazioni_colonnine (colonnina_id, created_at DESC);

-- ---------------------------------------------------------
-- Sicurezza Row Level Security (blocca API REST pubbliche Supabase)
-- ---------------------------------------------------------
ALTER TABLE public.colonnine_ev ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.segnalazioni_colonnine ENABLE ROW LEVEL SECURITY;

COMMIT;
