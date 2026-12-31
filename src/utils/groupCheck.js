const t = require('./i18n');

const warnedEntries = new Set();

// Cache: { userId: { timestamp, missingGroups } } — valid 5 menit
const missingGroupsCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit
const CACHE_MAX_ENTRIES = 1000;

// Public group: @username or t.me link (normalized to @username)
// Private group: numeric id starting with '-' (bot must be admin there)
// Any entry may carry an explicit button link: "ID|https://t.me/+HASH" (used for the join button,
// no bot admin needed); without it, private groups need the bot to be admin to create a link.
function parseRequiredGroups() {
    const raw = process.env.REQUIRED_GROUPS || '';
    return raw
        .split(',')
        .map(g => g.trim())
        .filter(Boolean)
        .map(entry => {
            const [idPart, linkPart] = entry.split('|').map(s => s.trim());
            const link = linkPart || null;
            if (/^-?\d+$/.test(idPart)) return { id: idPart, type: 'private', link };
            // Invite-hash links (t.me/+HASH, t.me/joinchat/HASH) cannot be used for membership checks
            if (/t\.me\/(\+|joinchat\/)/.test(idPart)) {
                if (!warnedEntries.has(entry)) {
                    warnedEntries.add(entry);
                    console.warn(`[GroupCheck] "${idPart}" adalah invite link - Telegram tidak bisa cek membership dengannya. Pakai ID numerik grup, boleh digabung dengan linknya: ID|LINK (ID dicetak bot saat bot melihat grup tersebut).`);
                }
                return null;
            }
            const match = idPart.match(/(?:t\.me\/|@)([A-Za-z0-9_]+)/);
            if (match) return { id: `@${match[1]}`, type: 'public', link };
            return null;
        })
        .filter(Boolean);
}

function isMember(member) {
    if (!member) return false;
    if (['member', 'administrator', 'creator'].includes(member.status)) return true;
    return member.status === 'restricted' && member.is_member === true;
}

// Returns the required groups the user has NOT joined (fail-closed on API error)
async function getMissingGroups(ctx, userId) {
    // Cek cache terlebih dahulu (valid 5 menit)
    const cacheEntry = missingGroupsCache.get(userId);
    if (cacheEntry && Date.now() - cacheEntry.timestamp < CACHE_TTL_MS) {
        return cacheEntry.missing;
    }

    const required = parseRequiredGroups();
    const missing = [];
    let hadError = false;
    for (const group of required) {
        try {
            const member = await ctx.api.getChatMember(group.id, userId);
            if (!isMember(member)) missing.push(group);
        } catch (error) {
            console.warn(`[GroupCheck] Cannot check membership in ${group.id}: ${error.message}`);
            hadError = true;
            missing.push(group);
        }
    }

    // Jangan cache hasil error: satu gangguan API tidak boleh mengunci semua
    // user lewat cache 5 menit. Hasil bersih disimpan dengan batas ukuran.
    if (!hadError) {
        if (missingGroupsCache.size >= CACHE_MAX_ENTRIES) {
            const now = Date.now();
            for (const [k, v] of missingGroupsCache) {
                if (now - v.timestamp >= CACHE_TTL_MS) missingGroupsCache.delete(k);
            }
            if (missingGroupsCache.size >= CACHE_MAX_ENTRIES) missingGroupsCache.clear();
        }
        missingGroupsCache.set(userId, { timestamp: Date.now(), missing });
    }
    return missing;
}

// In-memory invite link cache for private groups (bot must be admin to create one)
const inviteLinkCache = new Map();

async function getInviteLink(ctx, group) {
    if (group.link) return group.link;
    if (group.type === 'public') return `https://t.me/${group.id.slice(1)}`;
    if (inviteLinkCache.has(group.id)) return inviteLinkCache.get(group.id);
    try {
        const link = await ctx.api.createChatInviteLink(group.id);
        inviteLinkCache.set(group.id, link.invite_link);
        return link.invite_link;
    } catch (error) {
        console.warn(`[GroupCheck] Cannot create invite link for ${group.id}: ${error.message}`);
        return null;
    }
}

// Builds the "you must join" prompt: one button per group + a check-status button
async function buildJoinPrompt(ctx, missing, lang) {
    const rows = [];
    for (let i = 0; i < missing.length; i++) {
        const group = missing[i];
        const label = missing.length > 1
            ? `${t(lang, 'join_btn')} ${i + 1}`
            : t(lang, 'join_btn');
        const link = await getInviteLink(ctx, group);
        rows.push(link
            ? [{ text: label, url: link }]
            : [{ text: label, callback_data: 'join_fail' }]);
    }
    rows.push([{ text: t(lang, 'join_check_btn'), callback_data: 'check_join' }]);
    return {
        text: t(lang, 'join_required'),
        reply_markup: { inline_keyboard: rows }
    };
}

module.exports = { parseRequiredGroups, getMissingGroups, buildJoinPrompt };
