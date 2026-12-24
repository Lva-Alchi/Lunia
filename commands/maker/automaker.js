const { InlineKeyboard } = require('grammy');
const t = require('../../src/utils/i18n');
const fs = require('fs');
const path = require('path');
const { isSpotifyUrl, isYouTubeMusicUrl } = require('../../src/lib/playlist');
const { generateBatch, OUT_DIR, FONT_DIR } = require('../../src/lib/maker');
const { uploadVideo } = require('../../src/lib/upload');
const { fetchAndDownload } = require('../../src/lib/songdownloader');

/**
 * Sesi maker per user (memori). Cocok untuk satu bot instance.
 * Alur: /maker -> menu -> atur link/bg/font/opsi -> buat batch -> kirim video.
 * Sesi akan di-cleanup otomatis setelah 1 jam inaktif.
 */

const sessions = new Map();
const SESSION_TTL = 60 * 60 * 1000; // 1 jam
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // batas kirim video bot Telegram

function getSession(userId) {
    let s = sessions.get(userId);
    if (!s) {
        s = {
            links: [],
            background: null,
            font: null,
            lyrics: false,
            preview: false,
            awaiting: null,
            createdAt: Date.now()
        };
        sessions.set(userId, s);
    } else {
        // Perbarui timestamp aktivitas
        s.createdAt = Date.now();
    }
    return s;
}

// Bersihkan sesi kadaluarsa setiap 5 menit (background job, bukan per pemanggilan getSession)
setInterval(cleanupSessions, 5 * 60 * 1000);

function cleanupSessions() {
    const now = Date.now();
    for (const [userId, s] of sessions) {
        if (now - s.createdAt > SESSION_TTL) {
            sessions.delete(userId);
        }
    }
}

function clearSession(userId) {
    sessions.delete(userId);
}

function menuKeyboard(s) {
    const k = new InlineKeyboard();
    k.text(`🎵 Link Playlist (${s.links.length})`, 'maker.set_links')
        .text(`🖼️ Background: ${s.background ? '✅' : '❌'}`, 'maker.set_bg')
        .row()
        .text(`🔤 Font: ${s.font ? '✅' : '❌'}`, 'maker.set_font')
        .text(`📝 Lirik: ${s.lyrics ? '✅' : '❌'}`, 'maker.toggle_lyrics')
        .row()
        .text(`🔊 Preview Suara: ${s.preview ? '✅' : '❌'}`, 'maker.toggle_preview')
        .row()
        .text('🚀 Buat Batch', 'maker.build')
        .text('📤 Upload YouTube', 'maker.upload')
        .row()
        .text('❌ Batal', 'maker.cancel');
    return k;
}

function menuText(s, lang) {
    return t(lang, 'maker.pick') + '\n\n' +
        `🎵 ${t(lang, 'maker.links')}: ${s.links.length}\n` +
        `🖼️ ${t(lang, 'maker.background')}: ${s.background ? t(lang, 'maker.yes') : t(lang, 'maker.no')}\n` +
        `🔤 ${t(lang, 'maker.font')}: ${s.font ? t(lang, 'maker.yes') : t(lang, 'maker.no')}\n` +
        `📝 ${t(lang, 'maker.lyrics')}: ${s.lyrics ? t(lang, 'maker.yes') : t(lang, 'maker.no')}\n` +
        `🔊 ${t(lang, 'maker.preview')}: ${s.preview ? t(lang, 'maker.yes') : t(lang, 'maker.no')}`;
}

async function showMenu(ctx, s, edit) {
    const keyboard = menuKeyboard(s);
    const text = menuText(s, ctx.dbLang || 'en');
    if (edit) {
        try {
            await ctx.editMessageText(text, { reply_markup: keyboard });
        } catch (err) {
            console.error('Gagal edit message:', err.message);
        }
    } else {
        await ctx.reply(text, { reply_markup: keyboard });
    }
}

// grammY tidak punya api.downloadFile: ambil file_path via getFile, lalu unduh dari endpoint file Telegram.
async function downloadTgFile(ctx, fileId, dest) {
    const file = await ctx.api.getFile(fileId);
    const url = `https://api.telegram.org/file/bot${ctx.api.token}/${file.file_path}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Gagal mengunduh file Telegram: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const filePath = path.join(dest, path.basename(file.file_path));
    await fs.promises.mkdir(dest, { recursive: true });
    await fs.promises.writeFile(filePath, buf);
    return filePath;
}

async function handleCallback(ctx) {
    const data = ctx.callbackQuery.data;
    const userId = ctx.from.id;
    const lang = ctx.dbLang || 'en';
    const s = getSession(userId);

    if (data === 'maker.set_links') {
        await ctx.answerCallbackQuery();
        await ctx.reply(t(lang, 'maker.prompt_links'));
        s.awaiting = 'links';
        return;
    }

    if (data === 'maker.set_bg') {
        await ctx.answerCallbackQuery();
        await ctx.reply(t(lang, 'maker.ask_bg'));
        s.awaiting = 'bg';
        return;
    }

    if (data === 'maker.set_font') {
        await ctx.answerCallbackQuery();
        await ctx.reply(t(lang, 'maker.ask_font'));
        s.awaiting = 'font';
        return;
    }

    if (data === 'maker.toggle_lyrics') {
        s.lyrics = !s.lyrics;
        await ctx.answerCallbackQuery();
        await showMenu(ctx, s, true);
        return;
    }

    if (data === 'maker.toggle_preview') {
        s.preview = !s.preview;
        await ctx.answerCallbackQuery();
        await showMenu(ctx, s, true);
        return;
    }

    if (data === 'maker.build') {
        if (s.links.length === 0) {
            return await ctx.answerCallbackQuery({ text: t(lang, 'maker.no_links'), show_alert: true });
        }
        await ctx.answerCallbackQuery();
        return doBuild(ctx, s);
    }

    if (data === 'maker.upload') {
        if (s.links.length === 0) {
            return await ctx.answerCallbackQuery({ text: t(lang, 'maker.no_links'), show_alert: true });
        }
        await ctx.answerCallbackQuery();
        return doUpload(ctx, s);
    }

    if (data === 'maker.cancel') {
        clearSession(userId);
        await ctx.answerCallbackQuery();
        await ctx.reply(t(lang, 'maker.cancelled'));
        return;
    }

    await ctx.answerCallbackQuery();
}

async function doBuild(ctx, s) {
    const lang = ctx.dbLang || 'en';
    if (s.links.length === 0) {
        await ctx.reply(t(lang, 'maker.no_links'));
        return;
    }
    await ctx.reply(t(lang, 'maker.build_start'));
    try {
        const results = await generateBatch(s.links, {
            background: s.background,
            font: s.font,
            textFn: (item, idx) => item.title || `Lagu ${idx}`
        });
        for (const result of results) {
            if (result.size && result.size > MAX_VIDEO_BYTES) {
                await ctx.reply(`⚠️ Video ${result.title} > 50MB (${Math.round(result.size / 1024 / 1024)} MB), dikirim tanpa video`);
                continue;
            }
            await ctx.replyWithVideo(result.outPath, { caption: result.title });
        }
    } catch (err) {
        console.error('[maker.build] Error:', err);
        await ctx.reply(t(lang, 'maker.build_error', { error: err.message }));
    }
}

async function doUpload(ctx, s) {
    const lang = ctx.dbLang || 'en';
    if (s.links.length === 0) {
        await ctx.reply(t(lang, 'maker.no_links'));
        return;
    }
    await ctx.reply(t(lang, 'maker.upload_start'));
    try {
        // Generate video terlebih dahulu sebelum upload
        const results = await generateBatch(s.links, {
            background: s.background,
            font: s.font,
            textFn: (item, idx) => item.title || `Lagu ${idx}`
        });
        for (const result of results) {
            await ctx.reply(`⏳ Mengupload ${result.title}...`);
            await uploadVideo(result.outPath, { title: result.title });
        }
        await ctx.reply(t(lang, 'builder.upload_done'));
    } catch (err) {
        console.error('[maker.upload] Error:', err);
        await ctx.reply(t(lang, 'maker.upload_error', { error: err.message }));
    }
}

async function captureMessage(ctx) {
    const userId = ctx.from.id;
    const s = getSession(userId);
    const lang = ctx.dbLang || 'en';
    if (!s.awaiting) {
        return false;
    }

    // ===== AWAITING LINKS =====
    if (s.awaiting === 'links') {
        const text = ctx.message.text || '';
        const lines = text.split('\n').map(l => l.trim()).filter(l => l);
        if (lines.length === 0) {
            await ctx.reply(t(lang, 'maker.invalid_format', { use_cmd: '`url_audio | url_lirik | judul`' }));
            return true;
        }

        let saved = 0;
        for (const line of lines) {
            const parts = line.split('|').map(p => p.trim());
            if (parts.length < 1 || !parts[0]) continue;

            const audioInput = parts[0];
            const lyricsUrl = parts.length > 1 ? parts[1] : '';
            const title = parts.length > 2 ? parts[2] : 'Unknown';

            try {
                let audio = audioInput;
                let finalTitle = title;

                // Jika link Spotify atau YouTube Music, ambil data melalui API dan download audio
                if (isSpotifyUrl(audioInput) || isYouTubeMusicUrl(audioInput)) {
                    await ctx.reply(t(lang, 'maker.song_downloading', { title: title }));
                    const song = await fetchAndDownload(audioInput);
                    audio = song.audio; // path file lokal
                    finalTitle = song.title || title;
                } else {
                    // Validasi URL biasa
                    new URL(audio);
                }

                s.links.push({ audio, lyrics: lyricsUrl || null, title: finalTitle });
                saved++;
                await ctx.reply(t(lang, 'maker.link_received', { title: finalTitle }));
            } catch (err) {
                await ctx.reply(`❌ Gagal memproses "${title}": ${err.message}`);
            }
        }

        if (saved > 0) {
            await ctx.reply(t(lang, 'maker.links_saved', { count: saved }));
        }
        s.awaiting = null;
        return true;
    }

    // ===== AWAITING BACKGROUND (photo) =====
    if (s.awaiting === 'bg') {
        if (!ctx.message?.photo) {
            await ctx.reply(t(lang, 'maker.send_photo'));
            return true;
        }
        try {
            const photo = ctx.message.photo[ctx.message.photo.length - 1];
            const filePath = await downloadTgFile(ctx, photo.file_id, path.join(OUT_DIR, 'backgrounds'));
            s.background = filePath;
            s.awaiting = null;
            await ctx.reply(t(lang, 'maker.bg_saved'));
        } catch (err) {
            await ctx.reply(`❌ Gagal menyimpan background: ${err.message}`);
        }
        return true;
    }

    // ===== AWAITING FONT (.ttf / .otf) =====
    if (s.awaiting === 'font') {
        if (!ctx.message?.document) {
            await ctx.reply(t(lang, 'maker.send_font'));
            return true;
        }
        const mime = ctx.message.document.mime_type || '';
        const fileName = ctx.message.document.file_name || '';
        const isFont = /\.(ttf|otf)$/i.test(fileName) || mime.includes('font');
        if (!isFont) {
            await ctx.reply(t(lang, 'maker.font_invalid'));
            return true;
        }
        // Validasi ukuran maks 10 MB
        const maxSize = 10 * 1024 * 1024;
        if (ctx.message.document.file_size > maxSize) {
            await ctx.reply(t(lang, 'maker.font_invalid'));
            return true;
        }
        try {
            const filePath = await downloadTgFile(ctx, ctx.message.document.file_id, FONT_DIR);
            s.font = filePath;
            s.awaiting = null;
            await ctx.reply(t(lang, 'maker.font_saved'));
        } catch (err) {
            await ctx.reply(`❌ Gagal menyimpan font: ${err.message}`);
        }
        return true;
    }

    return true;
}

async function execute(ctx) {
    const userId = ctx.from.id;
    const s = getSession(userId);
    await showMenu(ctx, s, false);
}

module.exports = {
    name: 'maker',
    description: 'desc.maker',
    category: '🎵 MAKER',
    execute,
    getSession,
    clearSession,
    menuKeyboard,
    menuText,
    showMenu,
    downloadTgFile,
    handleCallback,
    doBuild,
    doUpload,
    captureMessage
};
