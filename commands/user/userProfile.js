const { InlineKeyboard } = require('grammy');

module.exports = {
    name: 'profile',
    description: 'desc.profile',
    showInMenu: true,
    async execute(ctx) {
        const user = ctx.dbUser;
        const pesan = `👤 **USER PROFILE**\n\n` +
                      `🆔 System ID: \`${user.customId}\`\n` +
                      `🗣 Language : *${user.language.toUpperCase()}*\n` +
                      `🔋 Quota: *${user.limitQuota}*`;

        const inlineKeyboard = new InlineKeyboard()
            // Row 1: change language
            .text('🇺🇸 English', 'action_lang_en')
            .text('🇮🇩 Indonesia', 'action_lang_id')
            .row()
            // Row 2: close (delete chat)
            .text('❌ Close', 'action_tutup');

        await ctx.reply(pesan, {
            parse_mode: 'Markdown',
            reply_markup: inlineKeyboard
        });
    }
};