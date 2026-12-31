const t = require('../../src/utils/i18n');
const { isAdminId } = require('../../src/utils/admin');

module.exports = {
    name: ['stop', 'restart'],
    description: 'desc.power',
    adminOnly: true,
    showInMenu: true,
    async execute(ctx) {
        if (!isAdminId(ctx.from.id)) return ctx.reply(t(ctx.dbLang, 'access_denied'));

        const text = ctx.message.text.toLowerCase();

        if (text.startsWith('/stop')) {
            await ctx.reply(t(ctx.dbLang, 'bot_stop') ,{ parse_mode: 'Markdown' });
            
            setTimeout(() => {
                console.log('🛑 Bot Stopped ...');
                process.exit(0);
            }, 1000);
        } 
        else if (text.startsWith('/restart')) {
            await ctx.reply(t(ctx.dbLang, 'bot_restart'), { parse_mode: 'Markdown' });
            
            setTimeout(() => {
                console.log('🔄 Bot Manually restarted...');
                process.exit(1); 
            }, 1000);
        }
    }
};