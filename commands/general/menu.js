const { Keyboard } = require('grammy');
const t = require('../../src/utils/i18n');
const { fontStyle } = require('../../src/lib/function');

module.exports = {
    name: 'menu',
    description: 'desc.menu',
    showInMenu: true,
    async execute(ctx) {
        const adminIds = (process.env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
        const isAdmin = adminIds.includes(String(ctx.from.id));
        const unique = new Set(ctx.commandsList.values());
        const categories = {};
        
        for (const cmd of unique) {
            if (cmd.showInMenu === false) continue;
            if (cmd.adminOnly && !isAdmin) continue;
            const categoryName = cmd.category || '📦 Others';
            if (!categories[categoryName]) {
                categories[categoryName] = [];
            }
            let cmdNames = Array.isArray(cmd.name) 
                ? cmd.name.map(n => `/${n}`).join(', ') 
                : `/${cmd.name}`;
            const cmdDesc = t(ctx.dbLang, cmd.description) || ' ';

            categories[categoryName].push({ names: cmdNames, desc: cmdDesc });
        }
        
        const raw = t(ctx.dbLang, 'listmenu');
        const styled = fontStyle(raw, 'serifBold');
        let menuText = `༺ ` + styled + ` ༻\n\n`;

        for (const [category, commands] of Object.entries(categories)) {
            menuText += `┏━━─> ${category}\n`;
            for (const cmd of commands) {
                menuText += `┠> ${cmd.names} - ${cmd.desc}\n`;
            }
            menuText += `\n`;
        }

        // Reply Keyboard (Bottom Menu) - grammY syntax
        /*
        const keyboard = new Keyboard()
            .text('👤 Profile').text('💳 Quota').row()
            .text('❌ Close')
            .resized();
        */

        await ctx.reply(menuText, {
            parse_mode: 'Markdown'
            // reply_markup: keyboard
        });
    }
};