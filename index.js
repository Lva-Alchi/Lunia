// ©ALCHI
const { logSystemError, logUserError } = require('./src/utils/logger');
// Jangan exit langsung — log error dan biarkan bot tetap berjalan.
// Setiap handler seharusnya sudah punya try/catch; jika tidak, error ini akan dicatat.
process.on('uncaughtException', (err) => {
    logSystemError(err);
    // Tidak memanggil process.exit(1) agar bot tidak mati total.
    // Error akan terbang ke bot.catch di bawah.
});
process.on('unhandledRejection', (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    logSystemError(err);
    // Biarkan event loop tetap hidup.
});

require('dotenv').config();
const userService = require('./src/database/services/userService');
const { connectDB } = require('./src/database/connection');
const { Bot, InlineKeyboard } = require('grammy');
const fs = require('fs');
const path = require('path');
const setupDevTools = require('./src/utils/devtools');
const automaker = require('./commands/maker/automaker');
const logmaintenance = require('./commands/admin/logmaintenance');
const { start: startLogMaintenance, stop: stopLogMaintenance } = require('./src/lib/logMaintenance');
const { start: startBackupJob, stop: stopBackupJob } = require('./src/lib/backup');
const backupCmd = require('./commands/admin/backup');
const t = require('./src/utils/i18n');
const { getAvailableLanguage } = require('./src/lib/function');
const { getMissingGroups, buildJoinPrompt } = require('./src/utils/groupCheck');

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN tidak ditemukan! periksa file .env");
}
if (token.includes('>') || token.includes('<')) {
    throw new Error("TELEGRAM_BOT_TOKEN masih menggunakan placeholder!");
}

// Admin/dev bot (ADMIN_IDS di .env, dipisah koma)
function isAdminId(id) {
    return (process.env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean).includes(String(id));
}

const bot = new Bot(token);
bot.commandsList = new Map();

// 1. MIDDLEWARE
// =======================================
bot.use(async (ctx, next) => {
    // Inject commandsList ke dalam setiap context (pengganti bot.context di Telegraf)
    ctx.commandsList = bot.commandsList;

    if (!ctx.from) return next();

    const userId = ctx.from.id;
    const tks = ctx.message?.text || '';
    const callbackData = ctx.callbackQuery?.data || '';
    
    // Deteksi bahasa bawaan Telegram user
    const available = getAvailableLanguage();
    const rawLang = ctx.from.language_code || 'en';
    let userLang = rawLang.substring(0, 2).toLowerCase();
    const isAvailable = available.some(lang => lang.code === userLang);
    if (!isAvailable) {
        userLang = 'en';
    }
    
    const userData = await userService.getUser(userId);
    const activeLang = userData?.language || userLang;

    // Set default context language agar t(ctx.dbLang, ...) tidak pernah undefined
    ctx.dbUser = userData;
    ctx.dbLang = activeLang;

    // Block Banned user
    if (userData && userData.isBanned) {
        const pesanBanned = t(activeLang, 'banned');
        
        if (ctx.message) return await ctx.reply(pesanBanned, { parse_mode: 'Markdown' });
        if (ctx.callbackQuery) return await ctx.answerCallbackQuery({ text: t(activeLang, 'is_banned'), show_alert: true });
        
        return;
    }
    
    // Whitelist untuk /start, /login, dan tombol login
    if (tks.startsWith('/start') || tks.startsWith('/login') || callbackData === 'btn_login') {
        return next();
    }

    // Whitelist callback gate join grup agar tidak loop
    if (callbackData === 'check_join' || callbackData === 'join_fail') {
        return next();
    }

    if ((callbackData.startsWith('logm_') || callbackData.startsWith('bk_')) && isAdminId(userId)) return next();

    // Admin/dev: command admin-only bebas gate join (penegakan admin-only ada di handler command)
    const invokedName = tks.startsWith('/') ? tks.slice(1).trim().split(/\s+/)[0].split('@')[0] : '';
    const invokedCmd = invokedName ? ctx.commandsList.get(invokedName) : null;
    if (isAdminId(userId) && invokedCmd && invokedCmd.adminOnly) return next();

    // Tolak user yang belum terdaftar
    if (!userData) {
        const pesanTolak = t(userLang, 'signFirst');
        const tombolMulai = new InlineKeyboard().text('🚀 Login / Sign-Up', 'btn_login');
        const missingGroups = await getMissingGroups(ctx, userId);
        if (missingGroups.length > 0) {
        const prompt = await buildJoinPrompt(ctx, missingGroups, activeLang);

        if (ctx.message) {
            return await ctx.reply(prompt.text, { reply_markup: prompt.reply_markup });
        }
        if (ctx.callbackQuery) {
            return await ctx.answerCallbackQuery({ text: t(activeLang, 'join_required'), show_alert: true });
        }
        return;
        }
        if (ctx.message) {
            return await ctx.reply(pesanTolak, {
                reply_markup: tombolMulai,
                parse_mode: 'Markdown'
            });
        }
        if (ctx.callbackQuery) {
            return await ctx.answerCallbackQuery({ text: t(userLang, 'signFirst'), show_alert: true });
        }
        return;
    }

    // Wajib join grup: blokir user terdaftar yang belum join semua grup wajib
    const missingGroups = await getMissingGroups(ctx, userId);
    if (missingGroups.length > 0) {
        const prompt = await buildJoinPrompt(ctx, missingGroups, activeLang);

        if (ctx.message) {
            return await ctx.reply(prompt.text, { reply_markup: prompt.reply_markup });
        }
        if (ctx.callbackQuery) {
            return await ctx.answerCallbackQuery({ text: t(activeLang, 'join_required'), show_alert: true });
        }
        return;
    }

    return next();
});

// DevTools dipasang setelah middleware context agar ctx.dbUser & ctx.dbLang tersedia saat eval
setupDevTools(bot);

// 2. AUTO-LOAD COMMANDS
// ======================================
const commandsPath = path.join(__dirname, 'commands');

const categoryStyles = {
    'general': '🌐 MENU UTAMA',
    'admin': '🛡 ADMIN',
    'user': '👤 USER',
    'games': '🎮 GAMES'
}; //Style ini akan dipakai juga pada tampilan menu bot

function readAllCommandFiles(dir) {
    let files = [];
    
    if (!fs.existsSync(dir)) {
        console.log(`[ERROR] Folder not found: ${dir}`);
        return files;
    }

    const items = fs.readdirSync(dir);

    for (const item of items) {
        const fullPath = path.join(dir, item);
        const stat = fs.statSync(fullPath);

        if (stat.isDirectory()) {
            console.log(`[SCAN] Scanning Sub-Folder: ${item}/`);
            files = files.concat(readAllCommandFiles(fullPath));
        } else if (item.endsWith('.js')) {
            files.push(fullPath);
        }
    }
    return files;
}

console.log('\n--- STARTING COMMANDS SCAN ---');
const commandFiles = readAllCommandFiles(commandsPath);

for (const filePath of commandFiles) {
    try {
        const command = require(filePath);
        
        if (command.name && command.execute) {
            const folderName = path.basename(path.dirname(filePath));
            
            // Auto-Categorize
            if (!command.category && folderName !== 'commands') {
                command.category = categoryStyles[folderName] || folderName;
            }

            const commandNames = Array.isArray(command.name) ? command.name : [command.name];
            
            for (const name of commandNames) {
                bot.commandsList.set(name, command); 
                
                bot.command(name, async (ctx) => {
                    try {
                        await command.execute(ctx);
                    } catch (error) {
                        console.error(`Error while executing /${name}:`, error);
                        logUserError(error, ctx);
                        await ctx.reply(t(ctx.dbLang || 'en', 'InternalError'));
                    }
                });
                console.log(`Loaded: /${name} (Category: ${command.category || 'Other'})`);
            }
        } else {
            console.log(`⚠️ Skipped: ${path.basename(filePath)} (Invalid Format)`);
        }
    } catch (err) {
        console.error(`❌ Failed to load: ${filePath}\nError:`, err.message);
        logSystemError(err);
    }
}
console.log('--------------------------------\n');

// 3. BUTTON & TEXT INTERACTION 
// ======================================
bot.callbackQuery('btn_login', async (ctx) => {
    await ctx.answerCallbackQuery();
    const loginCommand = bot.commandsList.get('login');
    if (loginCommand) {
        await loginCommand.execute(ctx);
    } else {
        await ctx.reply('Click this: /login');
    }
});

bot.hears('👤 Profile', async (ctx) => {
    const profilCommand = bot.commandsList.get('profile');
    if (profilCommand) await profilCommand.execute(ctx);
});

bot.hears('💳 Quota', async (ctx) => {
    await ctx.reply(t(ctx.dbLang, 'remainingQuota', { quota: ctx.dbUser.limitQuota }), { parse_mode: 'Markdown' });
});

bot.hears('❌ Close', async (ctx) => {
    await ctx.reply('🛑 Menu Closed', { reply_markup: { remove_keyboard: true } });
});

bot.callbackQuery('action_lang_en', async (ctx) => {
    await ctx.answerCallbackQuery(); 
    await userService.updateUser(ctx.from.id, { language: 'en' });
    await ctx.editMessageText('✅ Language successfully changed to English!');
});

bot.callbackQuery('action_lang_id', async (ctx) => {
    await ctx.answerCallbackQuery(); 
    await userService.updateUser(ctx.from.id, { language: 'id' });
    await ctx.editMessageText('✅ Bahasa berhasil diubah ke Indonesia!');
});

bot.callbackQuery('action_tutup', async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.deleteMessage();
});

// Cek ulang status join grup dari tombol prompt
bot.callbackQuery('check_join', async (ctx) => {
    const missing = await getMissingGroups(ctx, ctx.from.id);

    if (missing.length === 0) {
        await ctx.answerCallbackQuery();
        await ctx.editMessageText(t(ctx.dbLang, ctx.dbUser ? 'join_check_ok' : 'join_check_ok_login'));
        return;
    }

    // Belum lengkap: popup saja, jangan edit pesan (Telegram menolak edit dengan konten identik)
    await ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'join_check_fail'), show_alert: true });
});

bot.callbackQuery('join_fail', async (ctx) => {
    await ctx.answerCallbackQuery({ text: t(ctx.dbLang, 'join_link_fail'), show_alert: true });
});

// Log chat id agar developer bisa mengisi REQUIRED_GROUPS dengan ID grup private
bot.on('my_chat_member', async (ctx) => {
    const chat = ctx.myChatMember.chat;
    if (chat.type === 'group' || chat.type === 'supergroup') {
        console.log(`[GroupCheck] Bot added to group "${chat.title}" - ID: ${chat.id}`);
    }
});

// Referral callback handlers
bot.callbackQuery(/^referral_/, async (ctx) => {
    const referralCommand = bot.commandsList.get('referral');
    if (referralCommand && referralCommand.handleCallback) {
        await referralCommand.handleCallback(ctx);
    }
});

bot.callbackQuery('action_referral', async (ctx) => {
    await ctx.answerCallbackQuery();
    const referralCommand = bot.commandsList.get('referral');
    if (referralCommand) {
        await referralCommand.execute(ctx);
    }
});

bot.callbackQuery(/^copy_referral_/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const referralCommand = bot.commandsList.get('referral');
    if (referralCommand && referralCommand.handleCallback) {
        await referralCommand.handleCallback(ctx);
    }
});

bot.callbackQuery(/^share_referral_/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const referralCommand = bot.commandsList.get('referral');
    if (referralCommand && referralCommand.handleCallback) {
        await referralCommand.handleCallback(ctx);
    }
});

// Maker: tombol inline + input sesi (link / foto / font)
bot.callbackQuery(/^maker\./, async (ctx) => {
    await automaker.handleCallback(ctx);
});

// Menu v2: button-based navigation
bot.callbackQuery(/^menu_/, async (ctx) => {
    const menuCommand = bot.commandsList.get('menu');
    if (menuCommand && menuCommand.handleCallback) {
        await menuCommand.handleCallback(ctx);
    }
});

bot.on('message', async (ctx, next) => {
    const handled = await automaker.captureMessage(ctx);
    if (!handled) return next();
});

// Log maintenance: tombol inline admin
bot.callbackQuery(/^logm_/, async (ctx) => {
    await logmaintenance.handleCallback(ctx);
});

// Backup database: tombol inline admin
bot.callbackQuery(/^bk_/, async (ctx) => {
    await backupCmd.handleCallback(ctx);
});

// 4. GLOBAL ERROR HANDLER & START THE BOT
// ======================================
bot.catch((err) => {
    const ctx = err.ctx;
    const error = err.error;
    console.error(`[GRAMMY ERROR] Update ${ctx.update.update_id}:`, error);
    logUserError(error, ctx);
    ctx.reply(t(ctx.dbLang || 'en', 'InternalError')).catch(() => {});
});

(async () => {
    await connectDB();
    console.log(`\n🤖 Bot is running...`);
    // Mulai background job pemeliharaan log (baca setting dari settings.json)
    // Harus sebelum bot.start(): bot.start() long-polling dan tidak pernah resolve.
    startLogMaintenance(bot);
    startBackupJob(bot);
    await bot.start();
})().catch((err) => {
    console.error(`[STARTUP ERROR]`, err);
    logSystemError(err);
    process.exit(1);
});

process.once('SIGINT', () => { stopLogMaintenance(); stopBackupJob(); bot.stop(); });
process.once('SIGTERM', () => { stopLogMaintenance(); stopBackupJob(); bot.stop(); });
