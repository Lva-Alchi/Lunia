const { InlineKeyboard } = require('grammy');
const path = require('path');
const t = require('../../src/utils/i18n');
const { getBackup, updateBackup } = require('../../src/lib/settings');
const { start: startBackup, stop: stopBackup, runOnce, createSnapshot, listBackups } = require('../../src/lib/backup');
const { sendMailZip } = require('../../src/lib/sendmail');

function isAdminId(id) {
    return (process.env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean).includes(String(id));
}

function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function menuKeyboard(cfg, lang) {
    const on = cfg.enabled ? t(lang, 'adm.bk.off') : t(lang, 'adm.bk.on');
    return new InlineKeyboard()
        .text(`🔄 ${on}`, 'bk_toggle')
        .row()
        .text(`⏱ Interval: ${cfg.intervalHours} jam`, 'bk_setinterval')
        .text(`🗑 Max Age: ${cfg.maxAgeHours} jam`, 'bk_setmaxage')
        .row()
        .text(`📦 Zip Sebelum Hapus: ${cfg.zipBeforeDelete ? t(lang, 'adm.bk.yes') : t(lang, 'adm.bk.no')}`, 'bk_togglezip')
        .row()
        .text(`▶️ ${t(lang, 'adm.bk.run_now')}`, 'bk_run')
        .text(`💾 ${t(lang, 'adm.bk.snapshot_now')}`, 'bk_snapshot')
        .row()
        .text(`✉️ ${t(lang, 'adm.bk.sendmail')}`, 'bk_sendmail')
        .row()
        .text(`❌ ${t(lang, 'adm.bk.close')}`, 'bk_close');
}

function menuText(cfg, lang) {
    const files = listBackups();
    const totalSize = files.reduce((sum, f) => sum + f.size, 0);
    const status = cfg.enabled ? t(lang, 'adm.bk.enabled') : t(lang, 'adm.bk.disabled');
    return (
        `🗃 *${t(lang, 'adm.bk.title')}*\n\n` +
        `• ${t(lang, 'adm.bk.status')}: ${status}\n` +
        `• ${t(lang, 'adm.bk.interval')}: ${cfg.intervalHours} jam\n` +
        `• ${t(lang, 'adm.bk.maxage')}: ${cfg.maxAgeHours} jam\n` +
        `• ${t(lang, 'adm.bk.zip')}: ${cfg.zipBeforeDelete ? t(lang, 'adm.bk.yes') : t(lang, 'adm.bk.no')}\n` +
        `• ${t(lang, 'adm.bk.files')}: ${files.length} file (${formatBytes(totalSize)})\n\n` +
        `${t(lang, 'adm.bk.desc')}`
    );
}

module.exports = {
    name: 'backup',
    description: 'desc.backup',
    adminOnly: true,
    showInMenu: true,
    async execute(ctx) {
        if (!isAdminId(ctx.from.id)) {
            return ctx.reply(t(ctx.dbLang, 'access_denied'));
        }

        const args = ctx.message.text.trim().split(/\s+/);
        const sub = args[1];

        if (sub === 'on') {
            updateBackup({ enabled: true });
            startBackup(ctx.bot);
            return ctx.reply(t(ctx.dbLang, 'adm.bk.enabled_now'), { parse_mode: 'Markdown' });
        }
        if (sub === 'off') {
            updateBackup({ enabled: false });
            stopBackup();
            return ctx.reply(t(ctx.dbLang, 'adm.bk.disabled_now'), { parse_mode: 'Markdown' });
        }
        if (sub === 'interval') {
            const n = parseInt(args[2]);
            if (!n || n < 1) {
                return ctx.reply(t(ctx.dbLang, 'adm.bk.usage_interval'), { parse_mode: 'Markdown' });
            }
            updateBackup({ intervalHours: n });
            const cfg = getBackup();
            if (cfg.enabled) startBackup(ctx.bot);
            return ctx.reply(t(ctx.dbLang, 'adm.bk.interval_set', { hours: n }), { parse_mode: 'Markdown' });
        }
        if (sub === 'maxage') {
            const n = parseInt(args[2]);
            if (!n || n < 1) {
                return ctx.reply(t(ctx.dbLang, 'adm.bk.usage_maxage'), { parse_mode: 'Markdown' });
            }
            updateBackup({ maxAgeHours: n });
            return ctx.reply(t(ctx.dbLang, 'adm.bk.maxage_set', { hours: n }), { parse_mode: 'Markdown' });
        }
        if (sub === 'zip') {
            const val = args[2];
            if (val === 'on') {
                updateBackup({ zipBeforeDelete: true });
                return ctx.reply(t(ctx.dbLang, 'adm.bk.zip_on'), { parse_mode: 'Markdown' });
            }
            if (val === 'off') {
                updateBackup({ zipBeforeDelete: false });
                return ctx.reply(t(ctx.dbLang, 'adm.bk.zip_off'), { parse_mode: 'Markdown' });
            }
            return ctx.reply(t(ctx.dbLang, 'adm.bk.usage_zip'), { parse_mode: 'Markdown' });
        }
        if (sub === 'run') {
            const result = await runOnce();
            if (result.skipped) {
                return ctx.reply(t(ctx.dbLang, 'adm.bk.skipped_' + result.skipped), { parse_mode: 'Markdown' });
            }
            return ctx.reply(
                t(ctx.dbLang, 'adm.bk.run_done', {
                    processed: result.processed,
                    zipped: result.zipped,
                    deleted: result.deleted,
                    archive: result.archive ? path.basename(result.archive) : '-'
                }),
                { parse_mode: 'Markdown' }
            );
        }
        if (sub === 'snapshot') {
            const snap = await createSnapshot();
            if (!snap) {
                return ctx.reply(t(ctx.dbLang, 'adm.bk.no_db'), { parse_mode: 'Markdown' });
            }
            return ctx.reply(t(ctx.dbLang, 'adm.bk.snapshot_done', { file: snap.name }), { parse_mode: 'Markdown' });
        }
        if (sub === 'sendmail') {
            const email = (args.slice(2, 3).join(' ') || '').trim();
            if (!email) {
                return ctx.reply(t(ctx.dbLang, 'adm.bk.usage_sendmail'), { parse_mode: 'Markdown' });
            }
            const selection = args.slice(3).join(' ') || 'all';
            const files = listBackups();
            const result = await sendMailZip(email, files, selection, 'backup');
            if (result.ok) {
                return ctx.reply(t(ctx.dbLang, 'adm.common.sendmail_ok', { count: result.count, email }), { parse_mode: 'Markdown' });
            }
            const params = result.error === 'fail' ? { error: result.detail } : { email };
            return ctx.reply(t(ctx.dbLang, 'adm.bk.sendmail_fail_' + result.error, params), { parse_mode: 'Markdown' });
        }

        const cfg = getBackup();
        await ctx.reply(menuText(cfg, ctx.dbLang), {
            parse_mode: 'Markdown',
            reply_markup: menuKeyboard(cfg, ctx.dbLang)
        });
    },

    async handleCallback(ctx) {
        if (!isAdminId(ctx.from.id)) {
            return ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'access_denied'), show_alert: true });
        }

        const data = ctx.callbackQuery.data;
        const cfg = getBackup();

        // Edit pesan, abaikan jika konten & markup sama persis (Telegram 400 not modified)
        async function safeEdit(text, markup) {
            try {
                await ctx.editMessageText(text, {
                    parse_mode: 'Markdown',
                    reply_markup: markup
                });
            } catch (err) {
                if (err && err.message && err.message.includes('message is not modified')) {
                    await ctx.answerCallbackQuery();
                } else {
                    throw err;
                }
            }
        }

        if (data === 'bk_close') {
            await ctx.answerCallbackQuery();
            return ctx.deleteMessage().catch(() => {});
        }

        if (data === 'bk_toggle') {
            const next = !cfg.enabled;
            updateBackup({ enabled: next });
            if (next) startBackup(ctx.bot); else stopBackup();
            await ctx.answerCallbackQuery({ text: next ? t(ctx.dbLang, 'adm.bk.enabled_now') : t(ctx.dbLang, 'adm.bk.disabled_now') });
            const updated = getBackup();
            await safeEdit(menuText(updated, ctx.dbLang), menuKeyboard(updated, ctx.dbLang));
            return;
        }

        if (data === 'bk_togglezip') {
            updateBackup({ zipBeforeDelete: !cfg.zipBeforeDelete });
            await ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'adm.bk.zip_toggled') });
            const updated = getBackup();
            await safeEdit(menuText(updated, ctx.dbLang), menuKeyboard(updated, ctx.dbLang));
            return;
        }

        if (data === 'bk_run') {
            await ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'adm.bk.running') });
            const result = await runOnce();
            if (result.skipped) {
                await safeEdit(t(ctx.dbLang, 'adm.bk.skipped_' + result.skipped), menuKeyboard(cfg, ctx.dbLang));
            } else {
                await safeEdit(
                    t(ctx.dbLang, 'adm.bk.run_done', {
                        processed: result.processed,
                        zipped: result.zipped,
                        deleted: result.deleted,
                        archive: result.archive ? path.basename(result.archive) : '-'
                    }),
                    menuKeyboard(cfg, ctx.dbLang)
                );
            }
            return;
        }

        if (data === 'bk_snapshot') {
            await ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'adm.bk.running') });
            const snap = await createSnapshot();
            if (!snap) {
                await safeEdit(t(ctx.dbLang, 'adm.bk.no_db'), menuKeyboard(cfg, ctx.dbLang));
            } else {
                await safeEdit(t(ctx.dbLang, 'adm.bk.snapshot_done', { file: snap.name }), menuKeyboard(cfg, ctx.dbLang));
            }
            return;
        }

        if (data === 'bk_sendmail') {
            await ctx.answerCallbackQuery();
            return ctx.reply(t(ctx.dbLang, 'adm.bk.use_cmd', { cmd: '/backup sendmail <email> [seleksi]' }), { parse_mode: 'Markdown' });
        }

        if (data === 'bk_setinterval' || data === 'bk_setmaxage') {
            await ctx.answerCallbackQuery();
            const isInterval = data === 'bk_setinterval';
            return ctx.reply(
                t(ctx.dbLang, 'adm.bk.use_cmd', { cmd: isInterval ? '/backup interval <jam>' : '/backup maxage <jam>' }),
                { parse_mode: 'Markdown' }
            );
        }

        await ctx.answerCallbackQuery();
    }
};
