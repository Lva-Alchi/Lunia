'use strict';

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { isSpotifyUrl, isYouTubeMusicUrl } = require('./playlist');

const DOWNLOAD_DIR = path.join(process.cwd(), 'media', 'downloads');
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

/**
 * Kirim request GET ke Ryzumi API dan kembalikan JSON.
 * baseURL dapat di-override via env RYZUMI_BASE_URL.
 */
function apiGet(urlPath, query = {}) {
    return new Promise((resolve, reject) => {
        const base = process.env.RYZUMI_BASE_URL || 'https://api.ryzumi.net';
        const qs = new URLSearchParams(query).toString();
        const fullUrl = `${base}${urlPath}?${qs}`;
        const u = new URL(fullUrl);
        const client = u.protocol === 'https:' ? https : http;
        const req = client.get(fullUrl, (res) => {
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                if (res.statusCode >= 400) {
                    reject(new Error(`API ${res.statusCode}: ${data}`));
                    return;
                }
                try {
                    resolve(JSON.parse(data));
                } catch (e) {
                    resolve({ raw: data });
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(15000, () => { req.destroy(); reject(new Error('API timeout')); });
    });
}

/**
 * Resolve link Spotify/YouTube/YouTube Music ke data lagu melalui Ryzumi API.
 * Endpoint berdasarkan OpenAPI spec dari https://api.ryzumi.net/docs:
 *   - GET /api/downloader/spotify?url=<spotify_track_url>
 *   - GET /api/downloader/ytmp3?url=<youtube_url>
 *   - GET /api/downloader/v2/ytmp3?url=<youtube_url>
 *   - GET /api/downloader/all-in-one?url=<url>
 */
async function resolveSong(link) {
    const isSpotify = isSpotifyUrl(link);
    const isYT = isYouTubeMusicUrl(link) || /youtube\.com|youtu\.be/.test(link);

    // Urutan endpoint: yang spesifik dulu, baru yang umum
    const candidates = [];

    if (isSpotify) {
        candidates.push({ path: '/api/downloader/spotify', query: { url: link } });
    }
    if (isYT) {
        candidates.push({ path: '/api/downloader/v2/ytmp3', query: { url: link } });
        candidates.push({ path: '/api/downloader/ytmp3', query: { url: link } });
    }

    // Fallback umum untuk semua tipe link
    candidates.push(
        { path: '/api/downloader/all-in-one', query: { url: link } },
        { path: '/api/downloader/spotify', query: { url: link } },
        { path: '/api/downloader/ytmp3', query: { url: link } }
    );

    let lastError = null;
    for (const c of candidates) {
        try {
            const data = await apiGet(c.path, c.query);
            if (data && (data.audio || data.url || data.download || data.stream || data.title || data.success)) {
                return normalizeSongData(data, link);
            }
        } catch (err) {
            lastError = err;
            // Coba endpoint berikutnya
        }
    }

    // Jika semua endpoint gagal, throw error yang informatif
    throw new Error(`Tidak dapat mengambil data lagu dari link: ${link} (${lastError && lastError.message})`);
}

function normalizeSongData(data, originalLink) {
    // Spotify response: { success: true, metadata: { ... } }
    if (data.success && data.metadata) {
        const m = data.metadata;
        return {
            title: m.title || m.name || m.track || data.title || 'Unknown',
            artist: m.artist || m.artists || m.author || data.artist || 'Unknown',
            audio: m.url || m.audio || m.download || m.stream || m.file || data.url || null,
            thumbnail: m.thumbnail || m.cover || m.image || data.thumbnail || null,
            source: originalLink,
            duration: m.duration || m.lengthSeconds || data.duration || null
        };
    }

    // YouTube/ytmp3 response: { title, author, url, lengthSeconds, ... }
    return {
        title: data.title || data.name || data.track || 'Unknown',
        artist: data.artist || data.artists || data.author || 'Unknown',
        audio: data.audio || data.url || data.download || data.stream || data.file || null,
        thumbnail: data.thumbnail || data.cover || data.image || null,
        source: originalLink,
        duration: data.duration || data.lengthSeconds || null
    };
}

/**
 * Download file audio dari URL ke direktori lokal.
 * Mengembalikan path file lokal.
 */
async function downloadAudio(url, fileName, redirects = 3) {
    const dest = path.join(DOWNLOAD_DIR, fileName);
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        const client = u.protocol === 'https:' ? https : http;
        const file = fs.createWriteStream(dest);
        client.get(url, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                file.close();
                try { fs.unlinkSync(dest); } catch (_) {}
                if (redirects <= 0) return reject(new Error('Download gagal: terlalu banyak redirect'));
                return resolve(downloadAudio(new URL(res.headers.location, url).toString(), fileName, redirects - 1));
            }
            if (res.statusCode >= 400) {
                file.close();
                try { fs.unlinkSync(dest); } catch (_) {}
                reject(new Error(`Download gagal: HTTP ${res.statusCode}`));
                return;
            }
            res.pipe(file);
            file.on('finish', () => {
                file.close();
                resolve(dest);
            });
            file.on('error', reject);
        }).on('error', (err) => {
            file.close();
            try { fs.unlinkSync(dest); } catch (_) {}
            reject(err);
        });
    });
}

/**
 * Ambil dan download lagu dari link Spotify/YouTube Music.
 * Mengembalikan { audio: localPath, title, artist, thumbnail }.
 */
async function fetchAndDownload(link) {
    const song = await resolveSong(link);
    if (!song.audio) {
        throw new Error(`Tidak ada URL audio yang ditemukan untuk: ${song.title}`);
    }

    const safeTitle = String(song.title || 'track').replace(/[^a-z0-9]/gi, '_').toLowerCase();
    const localPath = await downloadAudio(song.audio, `${safeTitle}_${Date.now()}.mp3`);

    return {
        audio: localPath,
        title: song.title,
        artist: song.artist,
        thumbnail: song.thumbnail,
        source: link
    };
}

module.exports = { resolveSong, downloadAudio, fetchAndDownload, isSpotifyUrl, isYouTubeMusicUrl };
