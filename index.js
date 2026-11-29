//©ALCHI
const { logSystemError, logUserError } = require('./src/utils/logger');
process.on('uncaughtException', (err) => {
    logSystemError(err);
    process.exit(1); 
});
process.on('unhandledRejection', (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    logSystemError(err);
});

require('dotenv').config();
const userService = require('./src/database/services/userService');
const { connectDB } = require('./src/database/connection');
const { Bot, InlineKeyboard } = require('grammy');
const fs = require('fs');
const path = require('path');
const setupDevTools = require('./src/utils/devtools');
const t = require('./src/utils/i18n');
const { getAvailableLanguage } = require('./src/lib/function');

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN tidak ditemukan! periksa file .env");
}
if (token.includes('>') || token.includes('<')) {
    throw new Error("TELEGRAM_BOT_TOKEN masih menggunakan placeholder!");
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

    // Tolak user yang belum terdaftar
    if (!userData) {
        const pesanTolak = t(userLang, 'signFirst');
        const tombolMulai = new InlineKeyboard().text('🚀 Login / Sign-Up', 'btn_login');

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

    return next();
});

// DevTools dipasang setelah middleware context agar ctx.dbUser & ctx.dbLang tersedia saat eval
setupDevTools(bot);

// 2. AUTO-LOAD COMMANDS
// ======================================
const commandsPath = path.join(__dirname, 'commands');

const categoryStyles = {
    'general': '🌐 𝐆𝐄𝐍𝐄𝐑𝐀𝐋 🌐',
    'admin': '🛡 𝐀𝐃𝐌𝐈𝐍𝐒 ',
    'user': '👤 𝐔𝐒𝐄𝐑',
    'games': '🎮 𝐆𝐀𝐌𝐄𝐒'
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

console.log('\n--- 📂 STARTING COMMANDS SCAN ---');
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
                console.log(`✅ Loaded: /${name} (Category: ${command.category || '📦 Other'})`);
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
    await bot.start();
})().catch((err) => {
    console.error(`[STARTUP ERROR]`, err);
    logSystemError(err);
    process.exit(1);
});

process.once('SIGINT', () => bot.stop());
process.once('SIGTERM', () => bot.stop());