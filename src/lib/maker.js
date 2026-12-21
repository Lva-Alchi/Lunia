'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const util = require('util');
const execFilePromise = util.promisify(execFile);
const { isUrl } = require('./playlist');

/**
 * Generator video musik per segmen via ffmpeg (ffmpeg harus terpasang di sistem).
 * Setiap lagu dalam playlist menjadi 1 file MP4: background + audio + teks overlay.
 */

const OUT_DIR = path.join(process.cwd(), 'media', 'maker');
const FONT_DIR = path.join(OUT_DIR, 'fonts');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(FONT_DIR, { recursive: true });

const WIDTH = 1280;
const HEIGHT = 720;
// Default font: Roboto Black, fallback ke DejaVu, lalu null (teks di-skip jika tidak ada font)
const DEFAULT_FONT = '/usr/share/fonts/truetype/roboto/Roboto-Black.ttf';
const FALLBACK_FONTS = [
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
];

async function execFileAsync(cmd, args, options = {}) {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, options, (error, stdout, stderr) => {
            if (error) return reject(error);
            resolve(stdout ? stdout : stderr);
        });
    });
}

async function durationOf(input) {
    const { execFile } = require('child_process');
    return new Promise((resolve, reject) => {
        execFile('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', input], (error, stdout, stderr) => {
            if (error) {
                // Fallback: durasi default 3 menit jika ffprobe gagal
                resolve(180);
                return;
            }
            resolve(parseFloat(stdout ? stdout : stderr) || 180);
        });
    });
}

function escapeDrawtext(text) {
    return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/:/g, '\\:')
        .replace(/,/g, '\\,')
        .replace(/;/g, '\\;')
        .replace(/=/g, '\\=')
        .replace(/\[/g, '\\[')
        .replace(/\]/g, '\\]');
}

function resolveFont(font) {
    if (font && fs.existsSync(font)) return font;
    if (fs.existsSync(DEFAULT_FONT)) return DEFAULT_FONT;
    for (const f of FALLBACK_FONTS) {
        if (fs.existsSync(f)) return f;
    }
    return null;
}

function buildVideoFilter(background, font, text) {
    let vf = `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},format=yuv420p`;
    const fontFile = resolveFont(font);
    if (text && fontFile) {
        const safe = escapeDrawtext(text);
        // drawtext statis per segmen (bukan karaoke per-kata — butuh parser LRC untuk itu)
        vf += `,drawtext=fontfile='${fontFile}':text='${safe}':fontcolor=white:fontsize=40:x=(w-text_w)/2:y=(h-text_h)/2`;
    }
    return vf;
}

async function generateSegment({ index, audio, background, font, text, outPath }) {
    const duration = await durationOf(audio);
    const vf = buildVideoFilter(background, font, text);
    const args = [];

    if (background && fs.existsSync(background)) {
        args.push('-loop', '1', '-i', background);
    } else {
        args.push('-f', 'lavfi', '-i', `color=c=black:s=${WIDTH}x${HEIGHT}`);
    }

    args.push('-i', audio);
    args.push('-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-pix_fmt', 'yuv420p');
    args.push('-vf', vf);
    args.push('-t', String(duration));
    args.push('-c:a', 'aac', '-b:a', '128k');
    args.push('-shortest', '-y', outPath);

    await execFilePromise('ffmpeg', args);

    if (!fs.existsSync(outPath) || fs.statSync(outPath).size === 0) {
        throw new Error(`ffmpeg tidak menghasilkan video: ${outPath}`);
    }

    return { outPath, duration, size: fs.statSync(outPath).size };
}

async function generateBatch(items, { background, font, textFn, onProgress } = {}) {
    const results = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const title = item.title || `Track ${i + 1}`;
        const text = textFn ? textFn(item, i + 1) : title;
        const outPath = path.join(OUT_DIR, `maker_${Date.now()}_${i + 1}.mp4`);
        const res = await generateSegment({
            index: i + 1,
            audio: item.audio,
            background,
            font,
            text,
            outPath
        });
        results.push({ ...res, title, audio: item.audio, lyrics: item.lyrics });
        if (onProgress) onProgress(i + 1, items.length, res);
    }
    return results;
}

module.exports = { generateSegment, generateBatch, OUT_DIR, FONT_DIR };