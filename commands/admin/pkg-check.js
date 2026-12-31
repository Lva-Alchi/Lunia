const { exec } = require('child_process');
const util = require('util');
const execPromise = util.promisify(exec);
const t = require('../../src/utils/i18n.js');
const { isAdminId } = require('../../src/utils/admin');

module.exports = {
    name: 'npq',
    description: 'desc.npq',
    adminOnly: true,
    showInMenu: true,
    async execute(ctx) {
        if (!isAdminId(ctx.from.id)) return ctx.reply(t(ctx.dbLang, 'access_denied'));

        const textParts = ctx.message.text.split(' ');
        const pkgName = textParts[1];

        if (!pkgName || !/^[a-zA-Z0-9\-_.@\/]+$/.test(pkgName)) {
            return ctx.reply(t(ctx.dbLang, 'wrong_format') + ' /npq <package>', { parse_mode: "Markdown"});
        }

        ctx.reply(t(ctx.dbLang, 'loading'), { parse_mode: 'Markdown' });

        try {
            const { stdout, stderr } = await execPromise(`echo n | npx npq ${pkgName}`);
            
            const fullLog = `${stdout}\n${stderr}`;
            
            ctx.reply(`🛡️ *NPQ (${pkgName}):*\n\n\`\`\`text\n${fullLog.substring(0, 3000)}\n\`\`\``, { parse_mode: 'Markdown' });
        } catch (error) {
            const errorLog = error.stdout || error.stderr || error.message;
            ctx.reply(`⚠️ *NPQ (Warning!):*\n\n\`\`\`text\n${errorLog.substring(0, 3000)}\n\`\`\``, { parse_mode: 'Markdown' });
        }
    }
};