const userService = require('../../src/database/services/userService');
const t = require('../../src/utils/i18n.js');
const { getMissingGroups, buildJoinPrompt } = require('../../src/utils/groupCheck');

module.exports = {
    name: 'login',
    description: 'desc.login',
    showInMenu: true,
    async execute(ctx) {
        const userId = ctx.from.id;
        const username = ctx.from.username || ctx.from.first_name || 'Teman';
        
        // Extract referral code from command arguments
        const args = (ctx.message?.text || '').split(' ').slice(1);
        const referralCode = args[0] || null;
        
        let userData = await userService.getUser(userId);
        
        if (!userData) {
            // Wajib join grup sebelum bisa register
            const missing = await getMissingGroups(ctx, userId);
            if (missing.length > 0) {
                const prompt = await buildJoinPrompt(ctx, missing, ctx.dbLang);
                return await ctx.reply(prompt.text, { reply_markup: prompt.reply_markup });
            }

            const result = await userService.createUser(userId, username, ctx.dbLang, referralCode);
            userData = result.newUser;
            
            let msg = t(userData.language, 'register_success', { id: userData.customId, quota: userData.limitQuota });
            
            // Show referral bonus message if applicable
            if (result.referredReward > 0) {
                msg += '\n\n' + t(userData.language, 'referral.success', { amount: result.referredReward });
            }
            
            await ctx.reply(msg, { parse_mode: 'Markdown' });
            
            // Notify referrer if they got a reward
            if (result.referrerReward > 0 && userData.referredBy) {
                try {
                    const referrer = await userService.getUserByReferralCode(userData.referredBy);
                    if (referrer) {
                        const referrerMsg = t(referrer.language, 'referral.referrerReward', { 
                            name: username, 
                            amount: result.referrerReward 
                        });
                        await ctx.api.sendMessage(referrer.telegramId, referrerMsg, { parse_mode: 'Markdown' });
                    }
                } catch (error) {
                    console.error('[Login] Error notifying referrer:', error.message);
                }
            }
        } else {
            const msg = t(userData.language, 'alreadyRegistered', { id: userData.customId, quota: userData.limitQuota });
            await ctx.reply(msg, { parse_mode: 'Markdown' });
        }
    }
};