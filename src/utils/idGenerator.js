/**
 * Unique ID Generator Utility
 * Generates unique custom IDs and referral codes that are different from Telegram IDs
 */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Removed confusing chars: I, O, 1, 0
const CUSTOM_ID_PREFIX = 'LUN';
const REFERRAL_CODE_PREFIX = 'REF';

/**
 * Generate a random string of specified length
 * @param {number} length - Length of the random string
 * @returns {string} Random string
 */
function generateRandomString(length) {
    let result = '';
    for (let i = 0; i < length; i++) {
        result += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length));
    }
    return result;
}

/**
 * Generate a unique custom ID for a user
 * Format: LUN-XXXXXX (e.g., LUN-A7B9K2)
 * @param {Function} checkExists - Async function to check if ID already exists
 * @returns {Promise<string>} Unique custom ID
 */
async function generateCustomId(checkExists) {
    let customId;
    let attempts = 0;
    const maxAttempts = 100;

    do {
        const randomPart = generateRandomString(6);
        customId = `${CUSTOM_ID_PREFIX}-${randomPart}`;
        attempts++;
        
        if (attempts >= maxAttempts) {
            // Fallback: use timestamp-based ID
            customId = `${CUSTOM_ID_PREFIX}-${Date.now().toString(36).toUpperCase()}`;
            break;
        }
    } while (await checkExists(customId));

    return customId;
}

/**
 * Generate a unique referral code for a user
 * Format: REF-XXXXXX (e.g., REF-X9K2M4)
 * @param {Function} checkExists - Async function to check if code already exists
 * @returns {Promise<string>} Unique referral code
 */
async function generateReferralCode(checkExists) {
    let referralCode;
    let attempts = 0;
    const maxAttempts = 100;

    do {
        const randomPart = generateRandomString(6);
        referralCode = `${REFERRAL_CODE_PREFIX}-${randomPart}`;
        attempts++;
        
        if (attempts >= maxAttempts) {
            // Fallback: use timestamp-based code
            referralCode = `${REFERRAL_CODE_PREFIX}-${Date.now().toString(36).toUpperCase()}`;
            break;
        }
    } while (await checkExists(referralCode));

    return referralCode;
}

/**
 * Generate both custom ID and referral code at once
 * @param {Function} checkCustomIdExists - Async function to check custom ID existence
 * @param {Function} checkReferralCodeExists - Async function to check referral code existence
 * @returns {Promise<{customId: string, referralCode: string}>} Both unique IDs
 */
async function generateUserIds(checkCustomIdExists, checkReferralCodeExists) {
    const [customId, referralCode] = await Promise.all([
        generateCustomId(checkCustomIdExists),
        generateReferralCode(checkReferralCodeExists)
    ]);
    return { customId, referralCode };
}

/**
 * Migrate existing user data to add missing fields
 * @param {Object} user - User object from database
 * @param {Function} checkCustomIdExists - Async function to check custom ID existence
 * @param {Function} checkReferralCodeExists - Async function to check referral code existence
 * @returns {Promise<Object>} Updated user object with all required fields
 */
async function migrateUser(user, checkCustomIdExists, checkReferralCodeExists) {
    const updatedUser = { ...user };
    let needsUpdate = false;

    // Generate customId if missing or using old format (USER-{telegramId})
    if (!updatedUser.customId || updatedUser.customId.startsWith('USER-')) {
        updatedUser.customId = await generateCustomId(checkCustomIdExists);
        needsUpdate = true;
    }

    // Generate referralCode if missing or using old format
    if (!updatedUser.referralCode || updatedUser.referralCode.startsWith('USER-')) {
        updatedUser.referralCode = await generateReferralCode(checkReferralCodeExists);
        needsUpdate = true;
    }

    // Add missing referral fields with defaults
    if (updatedUser.referredBy === undefined) {
        updatedUser.referredBy = null;
        needsUpdate = true;
    }
    if (updatedUser.referralCount === undefined) {
        updatedUser.referralCount = 0;
        needsUpdate = true;
    }
    if (updatedUser.referralRewards === undefined) {
        updatedUser.referralRewards = 0;
        needsUpdate = true;
    }
    if (!updatedUser.referralHistory) {
        updatedUser.referralHistory = [];
        needsUpdate = true;
    }

    return { user: updatedUser, needsUpdate };
}

module.exports = {
    generateCustomId,
    generateReferralCode,
    generateUserIds,
    migrateUser,
    CUSTOM_ID_PREFIX,
    REFERRAL_CODE_PREFIX
};