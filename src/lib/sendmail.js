const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { sendFiles } = require('./email');

const execFileAsync = promisify(execFile);

const TMP_DIR = path.join(__dirname, '..', '..', '.tmp-send');

/**
 * Parse seleksi index (1...3, 1...5, 1,3,5, all) jadi list index 0-based.
 */
function parseSelection(input, maxIndex) {
    if (!input || input.toLowerCase() === 'all') {
        return Array.from({ length: maxIndex }, (_, i) => i);
    }
    const set = new Set();
    for (const part of String(input).split(/[,\s]+/)) {
        if (!part) continue;
        if (part.includes('...')) {
            const [a, b] = part.split('...').map(n => parseInt(n, 10));
            if (!Number.isNaN(a) && !Number.isNaN(b)) {
                for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= maxIndex) set.add(i - 1);
            }
        } else {
            const n = parseInt(part, 10);
            if (!Number.isNaN(n) && n >= 1 && n <= maxIndex) set.add(n - 1);
        }
    }
    return Array.from(set).sort((a, b) => a - b);
}

async function zipFiles(filePaths, name, outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').replace(/\.\d+Z?$/, '');
    const archivePath = path.join(outDir, `${name}-${stamp}.tar.gz`);
    await execFileAsync('tar', ['czf', archivePath, '-C', path.dirname(filePaths[0]), ...filePaths.map(p => path.basename(p))]);
    return archivePath;
}

/**
 * Kirim file terpilih (single/multi) ke email sebagai zip.
 * @param {string} email - tujuan
 * @param {Array<{name,path,size}>} files - semua file yang tersedia (urutan = index)
 * @param {string} selection - input seleksi (undefined/all/'1,3'/'1...5')
 * @param {string} label - nama arsip
 */
async function sendMailZip(email, files, selection, label) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, error: 'invalid_email' };
    }
    if (files.length === 0) {
        return { ok: false, error: 'no_files' };
    }
    const picked = parseSelection(selection, files.length).map(i => files[i]).filter(Boolean);
    if (picked.length === 0) {
        return { ok: false, error: 'no_files' };
    }

    const appName = process.env.APP_NAME || 'Your APP';
    const now = new Date();
    const subject = `backup (${appName})`;
    const body =
        `Backup ${label} dari ${appName}\n\n` +
        `1. File dikirim:\n${picked.map((p, i) => `   ${i + 1}. ${p.name} (${p.size} byte)`).join('\n')}\n` +
        `2. Tanggal dibuat: ${now.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}\n` +
        `3. Waktu dibuat: ${now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    let attachments;
    let tmpPath = null;

    if (picked.length === 1) {
        // single file: kirim langsung, tidak perlu zip
        attachments = [{ filename: path.basename(picked[0].path), path: picked[0].path }];
    } else {
        tmpPath = await zipFiles(picked.map(f => f.path), label.toLowerCase().replace(/\s+/g, '_'), TMP_DIR);
        attachments = [{ filename: path.basename(tmpPath), path: tmpPath }];
    }

    try {
        await sendFiles(email, subject, body, attachments);
        return { ok: true, count: picked.length };
    } catch (err) {
        return { ok: false, error: 'fail', detail: err.message };
    } finally {
        if (tmpPath && fs.existsSync(tmpPath)) {
            fs.unlinkSync(tmpPath);
        }
    }
}

module.exports = { sendMailZip, parseSelection };
