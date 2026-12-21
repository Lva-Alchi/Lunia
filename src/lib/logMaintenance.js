const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { getLogMaintenance } = require('./settings');

const LOGS_DIR = path.join(__dirname, '..', '..', 'logs');
const execFileAsync = promisify(execFile);

const ONE_HOUR_MS = 60 * 60 * 1000;

let intervalTimer = null;
let immediateTimer = null;

/**
 * Pastikan folder logs ada.
 */
function ensureLogsDir() {
    if (!fs.existsSync(LOGS_DIR)) {
        fs.mkdirSync(LOGS_DIR, { recursive: true });
    }
}

/**
 * Daftar file log (tidak termasuk arsip yang sudah dibuat).
 * @returns {Array<{name:string, path:string, mtime:Date, size:number}>}
 */
function listLogFiles() {
    ensureLogsDir();
    const files = fs.readdirSync(LOGS_DIR);
    const result = [];
    for (const name of files) {
        const fullPath = path.join(LOGS_DIR, name);
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        // Lewat arsip hasil zip sendiri agar tidak diproses ulang
        if (name.startsWith('archive_') && name.endsWith('.tar.gz')) continue;
        result.push({
            name,
            path: fullPath,
            mtime: stat.mtime,
            size: stat.size
        });
    }
    return result;
}

/**
 * Buat arsip tar.gz dari daftar file.
 * @param {string[]} filePaths
 * @returns {Promise<string>} path arsip
 */
function zipFiles(filePaths) {
    ensureLogsDir();
    const now = new Date();
    const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').replace(/\.\d{3}Z$/, 'Z');
    const archiveName = `archive_${stamp}.tar.gz`;
    const archivePath = path.join(LOGS_DIR, archiveName);

    // Tar tersedia di Alpine (busybox). Gunakan -C logs agar path di dalam arsip relatif.
    const args = ['czf', archivePath, '-C', LOGS_DIR, ...filePaths.map(p => path.basename(p))];
    return execFileAsync('tar', args).then(() => archivePath);
}

/**
 * Hapus daftar file.
 * @param {string[]} filePaths
 */
function deleteFiles(filePaths) {
    for (const p of filePaths) {
        try {
            fs.unlinkSync(p);
        } catch (err) {
            console.error(`[logMaintenance] Gagal hapus ${p}:`, err.message);
        }
    }
}

/**
 * Jalankan satu kali pemeliharaan log: zip file lebih tua dari maxAgeHours,
 * lalu hapus aslinya (jika zipBeforeDelete aktif).
 * @returns {Promise<{processed:number, zipped:number, deleted:number, archive:string|null}>}
 */
async function runOnce() {
    const cfg = getLogMaintenance();
    if (!cfg.enabled) {
        return { processed: 0, zipped: 0, deleted: 0, archive: null, skipped: 'disabled' };
    }

    const files = listLogFiles();
    const now = Date.now();
    const maxAgeMs = (cfg.maxAgeHours || 24) * ONE_HOUR_MS;

    const oldFiles = files.filter(f => now - f.mtime.getTime() > maxAgeMs);
    if (oldFiles.length === 0) {
        return { processed: 0, zipped: 0, deleted: 0, archive: null, skipped: 'no_old_files' };
    }

    let archivePath = null;
    if (cfg.zipBeforeDelete) {
        try {
            archivePath = await zipFiles(oldFiles.map(f => f.path));
        } catch (err) {
            console.error('[logMaintenance] Gagal zip:', err.message);
            // Lanjutkan hapus meski zip gagal? Aman: jangan hapus jika zip gagal dan zipBeforeDelete aktif.
            return { processed: oldFiles.length, zipped: 0, deleted: 0, archive: null, error: err.message };
        }
    }

    deleteFiles(oldFiles.map(f => f.path));

    console.log(`[logMaintenance] Diproses ${oldFiles.length} file log (arsip: ${archivePath || 'tidak ada'})`);
    return {
        processed: oldFiles.length,
        zipped: cfg.zipBeforeDelete ? oldFiles.length : 0,
        deleted: oldFiles.length,
        archive: archivePath
    };
}

/**
 * Zip file log lama ke arsip TANPA menghapus aslinya (cadangan).
 * @returns {Promise<{processed:number, zipped:number, archive:string|null, skipped?:string, error?:string}>}
 */
async function zipNow() {
    const files = listLogFiles();
    if (files.length === 0) {
        return { processed: 0, zipped: 0, archive: null, skipped: 'no_files' };
    }
    try {
        const archivePath = await zipFiles(files.map(f => f.path));
        return { processed: files.length, zipped: files.length, archive: archivePath };
    } catch (err) {
        console.error('[logMaintenance] Gagal zip now:', err.message);
        return { processed: files.length, zipped: 0, archive: null, error: err.message };
    }
}

/**
 * Hapus file log lama langsung TANPA arsip (hapus permanen).
 * @returns {Object}
 */
function clearNow() {
    const files = listLogFiles();
    if (files.length === 0) {
        return { processed: 0, deleted: 0, skipped: 'no_files' };
    }
    deleteFiles(files.map(f => f.path));
    return { processed: files.length, deleted: files.length };
}

/**
 * Mulai background job. Akan diulang setiap intervalHours.
 * @param {import('grammy').Bot} bot - bot instance (untuk kirim laporan ke admin opsional)
 */
function start(bot) {
    if (intervalTimer) {
        clearInterval(intervalTimer);
        intervalTimer = null;
    }
    if (immediateTimer) {
        clearTimeout(immediateTimer);
        immediateTimer = null;
    }

    const cfg = getLogMaintenance();
    if (!cfg.enabled) {
        console.log('[logMaintenance] Dinonaktifkan (enabled=false).');
        return;
    }

    const intervalMs = (cfg.intervalHours || 24) * ONE_HOUR_MS;
    intervalTimer = setInterval(async () => {
        try {
            await runOnce();
        } catch (err) {
            console.error('[logMaintenance] Error saat menjalankan job:', err.message);
        }
    }, intervalMs);

    // Jalankan sekali segera setelah bot nyala (tidak menunggu interval pertama)
    immediateTimer = setTimeout(() => {
        runOnce().catch(() => {});
    }, 5000);

    console.log(`[logMaintenance] Job aktif — setiap ${cfg.intervalHours} jam, file lebih tua dari ${cfg.maxAgeHours} jam, zip=${cfg.zipBeforeDelete}`);
}

// Hentikan job (interval + run awal) agar event loop tidak tertahan
function stop() {
    if (intervalTimer) {
        clearInterval(intervalTimer);
        intervalTimer = null;
    }
    if (immediateTimer) {
        clearTimeout(immediateTimer);
        immediateTimer = null;
    }
    console.log('[logMaintenance] Job dihentikan.');
}

module.exports = {
    runOnce,
    zipNow,
    clearNow,
    start,
    stop,
    listLogFiles,
    LOGS_DIR
};
