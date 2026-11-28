const userService = require('../../src/database/services/userService');
const t = require('../../src/utils/i18n');

module.exports = {
    name: 'start',
    description: 'desc.start',
    showInMenu: true,
    async execute(ctx) {
        const userId = ctx.from.id;
        const username = ctx.from.username || ctx.from.first_name || 'Teman';
        const tempLang = ctx.dbLang;
        let userData = await userService.getUser(userId);
        
        if (!userData) {
            const msg = t(tempLang, 'not_registered', { name: username });
            await ctx.reply(msg, { parse_mode: 'Markdown' });
        } else {
            const replyMessage = t(userData.language, 'welcome_back', {
                name: username,
                id: userId,
                quota: userData.limitQuota
            });
            await ctx.reply(replyMessage, { parse_mode: 'Markdown' });
        }
    }
};