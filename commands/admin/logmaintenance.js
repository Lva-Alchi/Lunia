const { InlineKeyboard } = require('grammy');
const t = require('../../src/utils/i18n');
const { getLogMaintenance, updateLogMaintenance } = require('../../src/lib/settings');
const { start: startMaintenance, stop: stopMaintenance, runOnce, zipNow, clearNow, listLogFiles } = require('../../src/lib/logMaintenance');
const { sendMailZip } = require('../../src/lib/sendmail');

const LOGS_DIR = require('../../src/lib/logMaintenance').LOGS_DIR;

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
    const on = cfg.enabled ? t(lang, 'adm.logm.off') : t(lang, 'adm.logm.on');
    return new InlineKeyboard()
        .text(`🔄 ${on}`, 'logm_toggle')
        .row()
        .text(`⏱ Interval: ${cfg.intervalHours} jam`, 'logm_setinterval')
        .text(`🗑 Max Age: ${cfg.maxAgeHours} jam`, 'logm_setmaxage')
        .row()
        .text(`📦 Zip Sebelum Hapus: ${cfg.zipBeforeDelete ? t(lang, 'adm.logm.yes') : t(lang, 'adm.logm.no')}`, 'logm_togglezip')
        .row()
        .text(`▶️ ${t(lang, 'adm.logm.run_now')}`, 'logm_run')
        .text(`📦 ${t(lang, 'adm.logm.zip_now')}`, 'logm_zipnow')
        .row()
        .text(`🗑 ${t(lang, 'adm.logm.clear_now')}`, 'logm_clearnow')
        .row()
        .text(`✉️ ${t(lang, 'adm.logm.sendmail')}`, 'logm_sendmail')
        .row()
        .text(`❌ ${t(lang, 'adm.logm.close')}`, 'logm_close');
}

function menuText(cfg, lang) {
    const files = listLogFiles();
    const totalSize = files.reduce((sum, f) => sum + f.size, 0);
    const status = cfg.enabled ? t(lang, 'adm.logm.enabled') : t(lang, 'adm.logm.disabled');
    return (
        `📋 *${t(lang, 'adm.logm.title')}*\n\n` +
        `• ${t(lang, 'adm.logm.status')}: ${status}\n` +
        `• ${t(lang, 'adm.logm.interval')}: ${cfg.intervalHours} jam\n` +
        `• ${t(lang, 'adm.logm.maxage')}: ${cfg.maxAgeHours} jam\n` +
        `• ${t(lang, 'adm.logm.zip')}: ${cfg.zipBeforeDelete ? t(lang, 'adm.logm.yes') : t(lang, 'adm.logm.no')}\n` +
        `• ${t(lang, 'adm.logm.files')}: ${files.length} file (${formatBytes(totalSize)})\n\n` +
        `${t(lang, 'adm.logm.desc')}`
    );
}

module.exports = {
    name: 'logmaintenance',
    description: 'desc.logmaintenance',
    adminOnly: true,
    showInMenu: true,
    async execute(ctx) {
        const adminIds = (process.env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
        if (!adminIds.includes(ctx.from.id.toString())) {
            return ctx.reply(t(ctx.dbLang, 'access_denied'));
        }

        const args = ctx.message.text.trim().split(/\s+/);
        const sub = args[1];

        // Pengaturan cepat lewat argumen
        if (sub === 'on') {
            updateLogMaintenance({ enabled: true });
            startMaintenance(ctx.bot);
            return ctx.reply(t(ctx.dbLang, 'adm.logm.enabled_now'), { parse_mode: 'Markdown' });
        }
        if (sub === 'off') {
            updateLogMaintenance({ enabled: false });
            stopMaintenance();
            return ctx.reply(t(ctx.dbLang, 'adm.logm.disabled_now'), { parse_mode: 'Markdown' });
        }
        if (sub === 'interval') {
            const n = parseInt(args[2]);
            if (!n || n < 1) {
                return ctx.reply(t(ctx.dbLang, 'adm.logm.usage_interval'), { parse_mode: 'Markdown' });
            }
            updateLogMaintenance({ intervalHours: n });
            const cfg = getLogMaintenance();
            if (cfg.enabled) startMaintenance(ctx.bot);
            return ctx.reply(t(ctx.dbLang, 'adm.logm.interval_set', { hours: n }), { parse_mode: 'Markdown' });
        }
        if (sub === 'maxage') {
            const n = parseInt(args[2]);
            if (!n || n < 1) {
                return ctx.reply(t(ctx.dbLang, 'adm.logm.usage_maxage'), { parse_mode: 'Markdown' });
            }
            updateLogMaintenance({ maxAgeHours: n });
            return ctx.reply(t(ctx.dbLang, 'adm.logm.maxage_set', { hours: n }), { parse_mode: 'Markdown' });
        }
        if (sub === 'zip') {
            const val = args[2];
            if (val === 'on') {
                updateLogMaintenance({ zipBeforeDelete: true });
                return ctx.reply(t(ctx.dbLang, 'adm.logm.zip_on'), { parse_mode: 'Markdown' });
            }
            if (val === 'off') {
                updateLogMaintenance({ zipBeforeDelete: false });
                return ctx.reply(t(ctx.dbLang, 'adm.logm.zip_off'), { parse_mode: 'Markdown' });
            }
            return ctx.reply(t(ctx.dbLang, 'adm.logm.usage_zip'), { parse_mode: 'Markdown' });
        }
        if (sub === 'run') {
            const result = await runOnce();
            if (result.skipped) {
                return ctx.reply(t(ctx.dbLang, 'adm.logm.skipped_' + result.skipped), { parse_mode: 'Markdown' });
            }
            return ctx.reply(
                t(ctx.dbLang, 'adm.logm.run_done', {
                    processed: result.processed,
                    zipped: result.zipped,
                    deleted: result.deleted,
                    archive: result.archive || '-'
                }),
                { parse_mode: 'Markdown' }
            );
        }
        if (sub === 'sendmail') {
            const email = (args[2] || '').trim();
            if (!email) {
                return ctx.reply(t(ctx.dbLang, 'adm.logm.usage_sendmail'), { parse_mode: 'Markdown' });
            }
            const selection = args.slice(3).join(' ') || 'all';
            const result = await sendMailZip(email, listLogFiles(), selection, 'log');
            if (result.ok) {
                return ctx.reply(t(ctx.dbLang, 'adm.common.sendmail_ok', { count: result.count, email }), { parse_mode: 'Markdown' });
            }
            const params = result.error === 'fail' ? { error: result.detail } : { email };
            return ctx.reply(t(ctx.dbLang, 'adm.logm.sendmail_fail_' + result.error, params), { parse_mode: 'Markdown' });
        }

        // Tampilan default: menu inline
        const cfg = getLogMaintenance();
        await ctx.reply(menuText(cfg, ctx.dbLang), {
            parse_mode: 'Markdown',
            reply_markup: menuKeyboard(cfg, ctx.dbLang)
        });
    },

    async handleCallback(ctx) {
        const adminIds = (process.env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
        if (!adminIds.includes(ctx.from.id.toString())) {
            return ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'access_denied'), show_alert: true });
        }

        const data = ctx.callbackQuery.data;
        const cfg = getLogMaintenance();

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

        if (data === 'logm_close') {
            await ctx.answerCallbackQuery();
            return ctx.deleteMessage().catch(() => {});
        }

        if (data === 'logm_toggle') {
            const next = !cfg.enabled;
            updateLogMaintenance({ enabled: next });
            if (next) startMaintenance(ctx.bot); else stopMaintenance();
            await ctx.answerCallbackQuery({ text: next ? t(ctx.dbLang, 'adm.logm.enabled_now') : t(ctx.dbLang, 'adm.logm.disabled_now') });
            const updated = getLogMaintenance();
            await safeEdit(menuText(updated, ctx.dbLang), menuKeyboard(updated, ctx.dbLang));
            return;
        }

        if (data === 'logm_togglezip') {
            updateLogMaintenance({ zipBeforeDelete: !cfg.zipBeforeDelete });
            await ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'adm.logm.zip_toggled') });
            const updated = getLogMaintenance();
            await safeEdit(menuText(updated, ctx.dbLang), menuKeyboard(updated, ctx.dbLang));
            return;
        }

        if (data === 'logm_run') {
            await ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'adm.logm.running') });
            const result = await runOnce();
            if (result.skipped) {
                await safeEdit(t(ctx.dbLang, 'adm.logm.skipped_' + result.skipped), menuKeyboard(cfg, ctx.dbLang));
            } else {
                await safeEdit(
                    t(ctx.dbLang, 'adm.logm.run_done', {
                        processed: result.processed,
                        zipped: result.zipped,
                        deleted: result.deleted,
                        archive: result.archive || '-'
                    }),
                    menuKeyboard(cfg, ctx.dbLang)
                );
            }
            return;
        }

        if (data === 'logm_zipnow') {
            await ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'adm.logm.running') });
            const result = await zipNow();
            if (result.skipped) {
                await safeEdit(t(ctx.dbLang, 'adm.logm.skipped_' + result.skipped), menuKeyboard(cfg, ctx.dbLang));
            } else if (result.error) {
                await safeEdit(`❌ Gagal zip: ${result.error}`, menuKeyboard(cfg, ctx.dbLang));
            } else {
                await safeEdit(
                    t(ctx.dbLang, 'adm.logm.zip_done', { count: result.zipped, archive: result.archive || '-' }),
                    menuKeyboard(cfg, ctx.dbLang)
                );
            }
            return;
        }

        if (data === 'logm_clearnow') {
            await ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'adm.logm.running') });
            const result = clearNow();
            if (result.skipped) {
                await safeEdit(t(ctx.dbLang, 'adm.logm.skipped_' + result.skipped), menuKeyboard(cfg, ctx.dbLang));
            } else {
                await safeEdit(
                    t(ctx.dbLang, 'adm.logm.clear_done', { count: result.deleted }),
                    menuKeyboard(cfg, ctx.dbLang)
                );
            }
            return;
        }

        if (data === 'logm_sendmail') {
            await ctx.answerCallbackQuery();
            return ctx.reply(t(ctx.dbLang, 'adm.logm.use_cmd', { cmd: '/logmaintenance sendmail <email> [seleksi]' }), { parse_mode: 'Markdown' });
        }

        if (data === 'logm_setinterval' || data === 'logm_setmaxage') {
            await ctx.answerCallbackQuery();
            const isInterval = data === 'logm_setinterval';
            return ctx.reply(
                t(ctx.dbLang, 'adm.logm.use_cmd', { cmd: isInterval ? '/logmaintenance interval <jam>' : '/logmaintenance maxage <jam>' }),
                { parse_mode: 'Markdown' }
            );
        }

        await ctx.answerCallbackQuery();
    }
};
