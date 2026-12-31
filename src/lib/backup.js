const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const mongoose = require('mongoose');
const { getBackup } = require('./settings');

const BACKUP_DIR = path.join(__dirname, '..', '..', 'backups');
const DB_PATH = path.join(__dirname, '..', '..', 'database.json');
const execFileAsync = promisify(execFile);

const ONE_HOUR_MS = 60 * 60 * 1000;

let intervalTimer = null;
let immediateTimer = null;

function ensureDir() {
    if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function stamp() {
    return new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').replace(/\.\d+Z$/, 'Z');
}

/**
 * Ambil isi database saat ini sebagai JSON string.
 */
async function readDatabase() {
    if (process.env.DB_ENGINE === 'mongodb') {
        const users = await mongoose.connection.db.collection('users').find({}).toArray();
        return JSON.stringify({ source: 'mongodb', exportedAt: new Date().toISOString(), users }, null, 2);
    }
    if (!fs.existsSync(DB_PATH)) return null;
    return fs.readFileSync(DB_PATH, 'utf8');
}

/**
 * Buat snapshot versioned DB baru di backups/.
 * @returns {Promise<{name,path,size}|null>}
 */
async function createSnapshot() {
    const data = await readDatabase();
    if (data === null) return null;
    ensureDir();
    const p = path.join(BACKUP_DIR, `db-${stamp()}.json`);
    fs.writeFileSync(p, data);
    const s = fs.statSync(p);
    return { name: path.basename(p), path: p, size: s.size, mtime: s.mtime };
}

/**
 * Daftar file backup yang ada (db-*.json).
 */
function listBackups() {
    ensureDir();
    const result = [];
    for (const name of fs.readdirSync(BACKUP_DIR)) {
        if (!name.startsWith('db-') || !name.endsWith('.json')) continue;
        const p = path.join(BACKUP_DIR, name);
        const s = fs.statSync(p);
        if (!s.isFile()) continue;
        result.push({ name, path: p, mtime: s.mtime, size: s.size });
    }
    return result.sort((a, b) => b.mtime - a.mtime);
}

/**
 * Jalankan satu siklus: buat snapshot baru, lalu bersihkan backup lebih tua dari maxAge
 * (zip dulu jika zipBeforeDelete).
 */
async function runOnce() {
    const cfg = getBackup();
    if (!cfg.enabled) return { skipped: 'disabled' };

    const snap = await createSnapshot();
    const processed = snap ? 1 : 0;

    const maxAgeMs = (cfg.maxAgeHours || 24) * ONE_HOUR_MS;
    const cutoff = Date.now() - maxAgeMs;
    const old = listBackups().filter(f => f.mtime.getTime() < cutoff && f.path !== snap?.path);

    let archive = null;
    let zipped = 0;
    let deleted = 0;

    if (old.length > 0) {
        if (cfg.zipBeforeDelete) {
            try {
                ensureDir();
                const p = path.join(BACKUP_DIR, `archive_${stamp()}.tar.gz`);
                await execFileAsync('tar', ['czf', p, '-C', BACKUP_DIR, ...old.map(f => f.name)]);
                archive = p;
                zipped = old.length;
            } catch (err) {
                console.error('[backup] Gagal zip:', err.message);
                return { processed, zipped: 0, deleted: 0, archive: null, error: err.message };
            }
        }
        for (const f of old) {
            try {
                fs.unlinkSync(f.path);
                deleted++;
            } catch (err) {
                console.error(`[backup] Gagal hapus ${f.name}:`, err.message);
            }
        }
    }

    console.log(`[backup] ${processed} snapshot dibuat, ${deleted} lama dihapus (arsip: ${archive || 'tidak ada'})`);
    return { processed, zipped, deleted, archive: archive || null };
}

function start(bot) {
    const cfg = getBackup();
    stop();
    if (!cfg.enabled) {
        console.log('[backup] Dinonaktifkan (enabled=false).');
        return;
    }
    const intervalMs = (cfg.intervalHours || 24) * ONE_HOUR_MS;
    immediateTimer = setTimeout(async () => {
        immediateTimer = null;
        try {
            await runOnce();
        } catch (err) {
            console.error('[backup] Error saat menjalankan job:', err.message);
        }
    }, 5000);
    intervalTimer = setInterval(async () => {
        try {
            await runOnce();
        } catch (err) {
            console.error('[backup] Error interval:', err.message);
        }
    }, intervalMs);
    console.log(`[backup] Job aktif — setiap ${cfg.intervalHours} jam, maxAge ${cfg.maxAgeHours} jam, zip=${cfg.zipBeforeDelete}`);
}

function stop() {
    if (intervalTimer) {
        clearInterval(intervalTimer);
        intervalTimer = null;
    }
    if (immediateTimer) {
        clearTimeout(immediateTimer);
        immediateTimer = null;
    }
    console.log('[backup] Job dihentikan.');
}

module.exports = {
    runOnce,
    createSnapshot,
    listBackups,
    start,
    stop,
    BACKUP_DIR
};
