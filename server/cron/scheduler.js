// ============================================================
// Scheduler Cron — Aggiornamento Prezzi + Riapertura Automatica
// ============================================================
const cron = require('node-cron');
const { runPrezziImport } = require('../scripts/importPrezzi');
const { runEvImport } = require('../scripts/importColonnineEv');
const pool = require('../db');

async function autoReopenStations() {
    try {
        // Riapre i distributori chiusi da più di 12 ore (chiusure crowdsourcing scadute)
        const result = await pool.query(`
            UPDATE stato_operativo
            SET stato = 'aperto', ultimo_aggiornamento = NOW()
            WHERE stato = 'chiuso'
              AND ultimo_aggiornamento < NOW() - INTERVAL '12 hours'
        `);
        if (result.rowCount > 0) {
            console.log(`🔓 [Cron] ${result.rowCount} stazioni riaperte automaticamente (chiuse da >12h)`);
        }

        // Riapre le colonnine EV segnalate come guaste da più di 12 ore
        const evResult = await pool.query(`
            UPDATE colonnine_ev
            SET stato = 'aperto', ultimo_aggiornamento = NOW()
            WHERE stato = 'chiuso'
              AND ultimo_aggiornamento < NOW() - INTERVAL '12 hours'
        `);
        if (evResult.rowCount > 0) {
            console.log(`🔓 [Cron] ${evResult.rowCount} colonnine EV riaperte automaticamente (segnalate guaste >12h fa)`);
        }
    } catch (err) {
        console.error('❌ [Cron] Errore riapertura automatica:', err.message);
    }
}

function initScheduler() {
    // Ogni mattina alle 08:35 — aggiornamento prezzi MIMIT
    cron.schedule('35 8 * * *', async () => {
        console.log('⏰ [Cron] Avvio aggiornamento automatico giornaliero prezzi MIMIT...');
        try {
            await runPrezziImport({ closePool: false });
        } catch (err) {
            console.error('❌ [Cron] Errore sincronizzazione giornaliera:', err.message);
        }
    }, {
        scheduled: true,
        timezone: 'Europe/Rome'
    });

    // Ogni domenica alle 04:00 — aggiornamento settimanale dataset nazionale colonnine EV (PUN)
    cron.schedule('0 4 * * 0', async () => {
        console.log('⚡ [Cron] Avvio aggiornamento settimanale dataset PUN colonnine EV...');
        try {
            await runEvImport({ closePool: false });
        } catch (err) {
            console.error('❌ [Cron] Errore sincronizzazione settimanale colonnine EV:', err.message);
        }
    }, {
        scheduled: true,
        timezone: 'Europe/Rome'
    });

    // Ogni 2 ore — riapertura automatica stazioni e colonnine chiuse da >12h
    cron.schedule('0 */2 * * *', autoReopenStations, {
        scheduled: true,
        timezone: 'Europe/Rome'
    });

    console.log('📅 Scheduler attivo: prezzi 08:35, colonnine EV domenica 04:00, riapertura auto ogni 2h.');
}

module.exports = { initScheduler };
