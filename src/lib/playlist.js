'use strict';

function isUrl(str) {
    if (typeof str !== 'string') return false;
    try {
        const url = new URL(str);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (_) {
        return false;
    }
}

function isSpotifyUrl(url) {
    try {
        const { hostname } = new URL(url);
        return hostname === 'open.spotify.com';
    } catch (_) {
        return false;
    }
}

function isYouTubeMusicUrl(url) {
    try {
        const { hostname } = new URL(url);
        return hostname === 'music.youtube.com' || hostname === 'youtube.com' || hostname === 'www.youtube.com';
    } catch (_) {
        return false;
    }
}

function parsePlaylist(text) {
    if (!text) return { audio: null, lyrics: null, title: null };
    // Format: url_audio | url_lirik | judul
    const parts = text.split('|').map(p => p.trim());
    const audio = parts[0] || null;
    // Deteksi link Spotify / YouTube Music: terima sebagai audio meskipun bukan file langsung
    if (audio && (isSpotifyUrl(audio) || isYouTubeMusicUrl(audio))) {
        return {
            audio,
            lyrics: parts.length > 1 && isUrl(parts[1]) ? parts[1] : null,
            title: parts.length > 2 ? parts[2] : null
        };
    }
    return {
        audio: isUrl(audio) ? audio : null,
        lyrics: parts.length > 1 && isUrl(parts[1]) ? parts[1] : (parts.length > 1 ? parts[1] : null),
        title: parts.length > 2 ? parts[2] : null
    };
}

module.exports = { parsePlaylist, isUrl, isSpotifyUrl, isYouTubeMusicUrl };