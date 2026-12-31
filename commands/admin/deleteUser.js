const userServices = require('../../src/database/services/userService.js');
const t = require('../../src/utils/i18n.js');
const { isAdminId } = require('../../src/utils/admin');

module.exports = {
  name: 'delUser',
  description: 'desc.delUser',
  adminOnly: true,
  showInMenu: true,
  async execute(ctx) {
    if (!isAdminId(ctx.from.id)) {
        return ctx.reply(t(ctx.dbLang, 'access_denied'));
    }
    
    const text = ctx.message.text;
    const args = text.split(/\s+/); 
    const targetIds = args.slice(1);
    
    if (targetIds.length === 0) {
      return ctx.reply(t(ctx.dbLang, 'wrong_format') + '`/delUser <id1> <id2> ...`', { parse_mode: 'Markdown' });
        }
    let successCount = 0;
    for (const targetId of targetIds) {
      const deleted = await userServices.deleteUsers(targetId);
      if (deleted) successCount++;
        }
    if (successCount > 0) {
      return ctx.reply(t(ctx.dbLang, 'success') + ` *${successCount}/${targetIds.length}* 🗑️`, { parse_mode: "Markdown" });
    } else {
      return ctx.reply(t(ctx.dbLang, 'user:notfound'))
    }
  }
};