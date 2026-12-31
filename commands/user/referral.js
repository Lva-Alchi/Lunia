const { InlineKeyboard } = require('grammy');
const userService = require('../../src/database/services/userService');
const t = require('../../src/utils/i18n');

module.exports = {
    name: 'referral',
    description: 'desc.referral',
    showInMenu: true,
    async execute(ctx) {
        const userId = ctx.from.id;
        // Guard: via tombol menu, context callback-only (ctx.message undefined)
        const args = (ctx.message?.text || '').split(' ').slice(1);
        const subCommand = args[0]?.toLowerCase();

        const userData = await userService.getUser(userId);
        if (!userData) {
            const msg = t(ctx.dbLang, 'signFirst');
            return await ctx.reply(msg, { parse_mode: 'Markdown' });
        }

        const referralStats = await userService.getReferralStats(userId);
        if (!referralStats) {
            return await ctx.reply(t(userData.language, 'referral.error.invalidCode'), { parse_mode: 'Markdown' });
        }

        const botUsername = ctx.me.username || 'YourBot';
        const shareLink = `https://t.me/${botUsername}?start=${referralStats.referralCode}`;

        if (subCommand === 'stats') {
            return await showDetailedStats(ctx, userData, referralStats, shareLink);
        }

        if (subCommand === 'history') {
            return await showReferralHistory(ctx, userData, referralStats);
        }

        // Default: show main referral info
        await showMainReferral(ctx, userData, referralStats, shareLink);
    }
};

async function showMainReferral(ctx, userData, referralStats, shareLink) {
    const msg = t(userData.language, 'referral.title') + '\n\n' +
        `🔑 **${t(userData.language, 'referral.yourCode')}:** \`${referralStats.referralCode}\`\n\n` +
        `📊 **${t(userData.language, 'referral.stats.totalInvites')}:** ${referralStats.referralCount}\n` +
        `💰 **${t(userData.language, 'referral.stats.quotaEarned')}:** ${referralStats.referralRewards}\n` +
        `📈 **${t(userData.language, 'referral.stats.maxLimit')}:** ${referralStats.maxReferrals}\n\n` +
        `📤 **${t(userData.language, 'referral.shareLink')}:**\n${shareLink}\n\n` +
        `💡 **Rewards:**\n` +
        `   • ${t(userData.language, 'referral.rewards.referrer', { amount: referralStats.rewardPerReferral })}\n` +
        `   • ${t(userData.language, 'referral.rewards.referred', { amount: referralStats.rewardForReferred })}`;

    const inlineKeyboard = new InlineKeyboard()
        .text('📊 ' + t(userData.language, 'referral.stats.title'), 'referral_stats')
        .text('📜 ' + t(userData.language, 'referral.history.title'), 'referral_history')
        .row()
        .text('📋 Copy Code', `copy_referral_${referralStats.referralCode}`)
        .text('🔗 Share Link', `share_referral_${referralStats.referralCode}`);

    await ctx.reply(msg, {
        parse_mode: 'Markdown',
        reply_markup: inlineKeyboard
    });
}

async function showDetailedStats(ctx, userData, referralStats, shareLink) {
    const progress = referralStats.maxReferrals > 0 
        ? Math.round((referralStats.referralCount / referralStats.maxReferrals) * 100)
        : 0;
    
    const progressBar = '█'.repeat(Math.floor(progress / 10)) + '░'.repeat(10 - Math.floor(progress / 10));

    const msg = t(userData.language, 'referral.stats.title') + '\n\n' +
        `🔑 **Code:** \`${referralStats.referralCode}\`\n` +
        `📊 **${t(userData.language, 'referral.stats.totalInvites')}:** ${referralStats.referralCount} / ${referralStats.maxReferrals}\n` +
        `📈 **Progress:** ${progressBar} ${progress}%\n` +
        `💰 **${t(userData.language, 'referral.stats.quotaEarned')}:** ${referralStats.referralRewards} Quota\n` +
        `🎁 **Per Referral:** ${referralStats.rewardPerReferral} Quota\n\n` +
        `📤 **Share Link:**\n${shareLink}`;

    const inlineKeyboard = new InlineKeyboard()
        .text('🔙 Back', 'referral_main')
        .text('📜 History', 'referral_history');

    await ctx.reply(msg, {
        parse_mode: 'Markdown',
        reply_markup: inlineKeyboard
    });
}

async function showReferralHistory(ctx, userData, referralStats) {
    const history = referralStats.referralHistory || [];
    
    let msg = t(userData.language, 'referral.history.title') + '\n\n';
    
    if (history.length === 0) {
        msg += t(userData.language, 'referral.history.empty');
    } else {
        history.slice(0, 10).forEach((entry, index) => {
            const date = new Date(entry.date).toLocaleDateString(userData.language === 'id' ? 'id-ID' : 'en-US');
            msg += `${index + 1}. \`${entry.referredId}\` - +${entry.reward} Quota (${date})\n`;
        });
        
        if (history.length > 10) {
            msg += `\n... and ${history.length - 10} more entries`;
        }
    }

    const inlineKeyboard = new InlineKeyboard()
        .text('🔙 Back', 'referral_main')
        .text('📊 Stats', 'referral_stats');

    await ctx.reply(msg, {
        parse_mode: 'Markdown',
        reply_markup: inlineKeyboard
    });
}

// Handle callback queries for inline keyboard
module.exports.handleCallback = async (ctx) => {
    const data = ctx.callbackQuery.data;
    const userId = ctx.from.id;
    const userData = await userService.getUser(userId);
    
    if (!userData) return;

    const referralStats = await userService.getReferralStats(userId);
    if (!referralStats) return;

    const botUsername = ctx.me.username || 'YourBot';
    const shareLink = `https://t.me/${botUsername}?start=${referralStats.referralCode}`;

    if (data === 'referral_main') {
        await showMainReferral(ctx, userData, referralStats, shareLink);
    } else if (data === 'referral_stats') {
        await showDetailedStats(ctx, userData, referralStats, shareLink);
    } else if (data === 'referral_history') {
        await showReferralHistory(ctx, userData, referralStats);
    } else if (data.startsWith('copy_referral_')) {
        const code = data.replace('copy_referral_', '');
        await ctx.answerCallbackQuery(t(userData.language, 'referral.copied', { code }), { show_alert: true });
    } else if (data.startsWith('share_referral_')) {
        const code = data.replace('share_referral_', '');
        await ctx.answerCallbackQuery(t(userData.language, 'referral.shareLinkCopied'), { show_alert: true });
    }
};