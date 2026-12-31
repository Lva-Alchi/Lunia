const { InlineKeyboard } = require('grammy');
const t = require('../../src/utils/i18n');
const { isAdminId } = require('../../src/utils/admin');

module.exports = {
    name: 'menu',
    description: 'desc.menu',
    showInMenu: true,
    async execute(ctx) {
        await sendMainMenu(ctx);
    }
};
        
async function sendMainMenu(ctx) {
    const isAdmin = isAdminId(ctx.from.id);
    const commandsList = ctx.commandsList || new Map();
    const unique = new Set(commandsList.values());
    const categories = {};

    for (const cmd of unique) {
        if (cmd.showInMenu === false) continue;
        if (cmd.adminOnly && !isAdmin) continue;
        const categoryName = cmd.category || '📦 Others';
        if (!categories[categoryName]) {
            categories[categoryName] = [];
        }
        categories[categoryName].push(cmd);
    }

    const keyboard = new InlineKeyboard();
    for (const category of Object.keys(categories)) {
        keyboard.text(category, `menu_cat_${encodeURIComponent(category)}`).row();
    }
    keyboard.text(t(ctx.dbLang, 'btn_close'), 'menu_close');
        
    const text = t(ctx.dbLang, 'menu_main_title') || '🌐 Main Menu';
    await ctx.reply(text, { reply_markup: keyboard });
}

async function sendCategoryMenu(ctx, category) {
    const isAdmin = isAdminId(ctx.from.id);
    const commandsList = ctx.commandsList || new Map();
    const unique = new Set(commandsList.values());
    const commands = [];

    for (const cmd of unique) {
        if (cmd.showInMenu === false) continue;
        if (cmd.adminOnly && !isAdmin) continue;
        if ((cmd.category || '📦 Others') === category) {
            commands.push(cmd);
        }
    }

    const keyboard = new InlineKeyboard();
    for (const cmd of commands) {
        const cmdName = Array.isArray(cmd.name) ? cmd.name[0] : cmd.name;
        const desc = t(ctx.dbLang, cmd.description) || '';
        keyboard.text(`${cmdName} - ${desc}`, `menu_cmd_${cmdName}`).row();
    }
    keyboard.text(t(ctx.dbLang, 'btn_back'), 'menu_back').row();
    keyboard.text(t(ctx.dbLang, 'btn_close'), 'menu_close');

    const text = t(ctx.dbLang, 'menu_category_title', { category }) || `📁 ${category}`;
    try {
        await ctx.editMessageText(text, { reply_markup: keyboard });
    } catch (err) {
        // Tombol basi / pesan sudah dihapus -> kirim pesan baru dengan keyboard
        await ctx.reply(text, { reply_markup: keyboard });
    }
}

module.exports.handleCallback = async (ctx) => {
    const data = ctx.callbackQuery.data;
    await ctx.answerCallbackQuery();

    if (data === 'menu_back') {
        await sendMainMenu(ctx);
    } else if (data === 'menu_close') {
        await ctx.deleteMessage();
    } else if (data.startsWith('menu_cat_')) {
        const category = decodeURIComponent(data.slice(9));
        await sendCategoryMenu(ctx, category);
    } else if (data.startsWith('menu_cmd_')) {
        const cmdName = data.slice(9);
        const commandsList = ctx.commandsList || new Map();
        const cmd = commandsList.get(cmdName);
        if (cmd) {
            await cmd.execute(ctx);
        }
    }
};