const userService = require('../../src/database/services/userService.js');
const t = require('../../src/utils/i18n.js');
const { isAdminId } = require('../../src/utils/admin');

module.exports = {
    name: 'setlimit',
    description: 'desc.setlimit',
    adminOnly: true,
    showInMenu: true,
    async execute(ctx) {
        if (!isAdminId(ctx.from.id)) return ctx.reply(t(ctx.dbLang, 'access_denied'));

        const args = ctx.message.text.split(' ');
        const targetId = args[1];
        const newLimit = parseInt(args[2]);

        if (!targetId || isNaN(newLimit)) {
            return ctx.reply(t(ctx.dbLang, 'wrong_format') + "`/setlimit <USER_ID> <AMOUNT>`", { parse_mode: 'Markdown' });
        }

        const updated = await userService.updateUser(targetId, { limitQuota: newLimit });

        if (updated) {
            ctx.reply(t(ctx.dbLang, 'success:setlimit', { amount: updated.limitQuota }), { parse_mode: 'Markdown' });
        } else {
            ctx.reply(t(ctx.dbLang, 'user:notfound'));
        }
    }
};