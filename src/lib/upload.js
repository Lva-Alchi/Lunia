'use strict';

const fs = require('fs');

/**
 * Upload video ke YouTube Data API v3 (resumable upload).
 * Butuh YOUTUBE_ACCESS_TOKEN di .env. Jika tidak ada, lempar error dengan
 * kode YOUTUBE_NOT_CONFIGURED agar pemanggil bisa memberi pesan jelas.
 */

async function uploadVideo(filePath, { title = 'Video Musik', description = '' } = {}) {
    const token = process.env.YOUTUBE_ACCESS_TOKEN;
    if (!token) {
        const err = new Error('YOUTUBE_ACCESS_TOKEN belum dikonfigurasi di .env');
        err.code = 'YOUTUBE_NOT_CONFIGURED';
        throw err;
    }

    if (!fs.existsSync(filePath)) {
        throw new Error('File video tidak ditemukan');
    }

    const size = fs.statSync(filePath).size;
    const metadata = JSON.stringify({
        snippet: { title, description },
        status: { privacyStatus: 'private' }
    });

    // 1. Inisiasi sesi resumable -> dapatkan URL unggah dari header Location
    const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Type': 'video/mp4',
            'X-Upload-Content-Length': String(size)
        },
        body: metadata
    });

    if (!init.ok) {
        const body = await init.text().catch(() => '');
        throw new Error(`YouTube inisiasi gagal (${init.status}): ${body}`);
    }

    const sessionUrl = init.headers.get('Location');
    if (!sessionUrl) {
        throw new Error('YouTube tidak mengembalikan URL sesi unggah');
    }

    // 2. Unggah file ke URL sesi
    const put = await fetch(sessionUrl, {
        method: 'PUT',
        headers: {
            'Content-Type': 'video/mp4',
            'Content-Length': String(size)
        },
        body: fs.createReadStream(filePath),
        duplex: 'half'
    });

    if (!put.ok) {
        const body = await put.text().catch(() => '');
        throw new Error(`YouTube unggah gagal (${put.status}): ${body}`);
    }

    const data = await put.json();
    return {
        videoId: data.id,
        url: `https://youtu.be/${data.id}`,
        title: (data.snippet && data.snippet.title) || title
    };
}

module.exports = { uploadVideo };
