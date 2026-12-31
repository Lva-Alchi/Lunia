const { InlineKeyboard } = require('grammy');
const userService = require('../../src/database/services/userService');
const t = require('../../src/utils/i18n');

module.exports = {
    name: 'profile',
    description: 'desc.profile',
    showInMenu: true,
    async execute(ctx) {
        const user = ctx.dbUser;
        const userId = ctx.from.id;
        
        // Guard: user not found in DB (should not happen after middleware, but defensive)
        if (!user) {
            return await ctx.reply(t(ctx.dbLang || 'en', 'userNotFound'), { parse_mode: 'Markdown' });
        }

        // Get referral stats
        const referralStats = await userService.getReferralStats(userId);
        
        let pesan = `👤 **USER PROFILE**\n\n` +
                      `🆔 System ID: \`${user.customId}\`\n` +
                      `🪪 Telegram ID: \`${userId}\`\n` +
                      `🗣 Language : *${(user.language || 'EN').toUpperCase()}*\n` +
                      `🔋 Quota: *${user.limitQuota}*`;
        
        // Add referral info if available
        if (referralStats) {
            pesan += `\n\n🔗 **Referral:**\n` +
                     `   Code: \`${referralStats.referralCode}\`\n` +
                     `   Invites: ${referralStats.referralCount}/${referralStats.maxReferrals}\n` +
                     `   Earned: ${referralStats.referralRewards} Quota`;
        }

        const inlineKeyboard = new InlineKeyboard()
            // Row 1: change language
            .text('🇺🇸 English', 'action_lang_en')
            .text('🇮🇩 Indonesia', 'action_lang_id')
            .row()
            // Row 2: referral & close
            .text('🔗 Referral', 'action_referral')
            .text('❌ Close', 'action_tutup');

        await ctx.reply(pesan, {
            parse_mode: 'Markdown',
            reply_markup: inlineKeyboard
        });
    }
};