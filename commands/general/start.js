const userService = require('../../src/database/services/userService');
const t = require('../../src/utils/i18n');
const { getMissingGroups, buildJoinPrompt } = require('../../src/utils/groupCheck');

module.exports = {
    name: 'start',
    description: 'desc.start',
    showInMenu: true,
    async execute(ctx) {
        const userId = ctx.from.id;
        const username = ctx.from.username || ctx.from.first_name || 'Teman';
        const tempLang = ctx.dbLang;
        
        // Extract referral code from deep link payload (/start <referralCode>)
        // Guard: via tombol menu, context callback-only (ctx.message undefined)
        const args = (ctx.message?.text || '').split(' ').slice(1);
        const referralCode = args[0] || null;

        let userData = await userService.getUser(userId);
        
        if (!userData) {
            // Check group-join gate before registration
            const missing = await getMissingGroups(ctx, userId);
            if (missing.length > 0) {
                const prompt = await buildJoinPrompt(ctx, missing, tempLang);
                return await ctx.reply(prompt.text, { reply_markup: prompt.reply_markup });
            }

            // New user with referral code from deep link
            if (referralCode) {
                const result = await userService.createUser(userId, username, tempLang, referralCode);
                userData = result.newUser;
                
                let msg = t(userData.language, 'welcome_new', { 
                    name: username, 
                    id: userData.customId, 
                    quota: userData.limitQuota 
                });
                
                // Show referral bonus message
                if (result.referredReward > 0) {
                    msg += '\n\n' + t(userData.language, 'referral.success', { amount: result.referredReward });
                }
                
                await ctx.reply(msg, { parse_mode: 'Markdown' });
                
                // Notify referrer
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
                        console.error('[Start] Error notifying referrer:', error.message);
                    }
                }
            } else {
                // New user without referral code
                const msg = t(tempLang, 'not_registered', { name: username });
                await ctx.reply(msg, { parse_mode: 'Markdown' });
            }
        } else {
            // Existing user - show welcome back
            const replyMessage = t(userData.language, 'welcome_back', {
                name: username,
                id: userData.customId,
                quota: userData.limitQuota
            });
            await ctx.reply(replyMessage, { parse_mode: 'Markdown' });
        }
    }
};