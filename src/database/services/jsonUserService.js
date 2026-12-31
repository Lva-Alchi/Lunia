const fs = require('fs');
const path = require('path');
const { generateUserIds, migrateUser } = require('../../utils/idGenerator');

const DB_PATH = path.join(__dirname, '..', '..', '..', 'database.json');

// Referral config from env with defaults
const REFERRAL_REWARD_REFERRER = parseInt(process.env.REFERRAL_REWARD_REFERRER) || 10;
const REFERRAL_REWARD_REFERRED = parseInt(process.env.REFERRAL_REWARD_REFERRED) || 5;
const REFERRAL_MAX_PER_USER = parseInt(process.env.REFERRAL_MAX_PER_USER) || 50;

function readDB() {
    try {
        const data = fs.readFileSync(DB_PATH, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        if (error.code === 'ENOENT') return { users: [] };
        console.error('[JSONService] Error reading database:', error.message);
        throw error;
    }
}

function writeDB(data) {
    try {
        fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
    } catch (error) {
        console.error('[JSONService] Error writing database:', error.message);
        throw error;
    }
}

// Antrian tulis: semua operasi baca-modifikasi-tulis disequransikan
// agar dua operasi konkuren tidak saling menimpa (stale copy menang).
let writeQueue = Promise.resolve();
function withLock(task) {
    const run = writeQueue.then(task, task); // lanjut walau tugas sebelumnya gagal
    writeQueue = run.catch(() => {});          // jaga antrean tetap hidup
    return run;
}

/**
 * Check if customId exists in database
 * @param {string} customId - Custom ID to check
 * @returns {Promise<boolean>} True if exists
 */
async function checkCustomIdExists(customId) {
    const db = readDB();
    return db.users.some(user => user.customId === customId);
}

/**
 * Check if referralCode exists in database
 * @param {string} referralCode - Referral code to check
 * @returns {Promise<boolean>} True if exists
 */
async function checkReferralCodeExists(referralCode) {
    const db = readDB();
    return db.users.some(user => user.referralCode === referralCode);
}

/**
 * Migrate all existing users to new schema
 * @returns {Promise<number>} Number of users migrated
 */
async function migrateAllUsers() {
    const db = readDB();
    let migratedCount = 0;

    for (let i = 0; i < db.users.length; i++) {
        const { user: updatedUser, needsUpdate } = await migrateUser(
            db.users[i],
            checkCustomIdExists,
            checkReferralCodeExists
        );
        
        if (needsUpdate) {
            db.users[i] = updatedUser;
            migratedCount++;
        }
    }

    if (migratedCount > 0) {
        writeDB(db);
        console.log(`[JSONService] Migrated ${migratedCount} users to new schema`);
    }

    return migratedCount;
}

class JSONUserService {
    /**
     * Retrieves a user from the JSON database based on their Telegram ID.
     * Also migrates user data if needed.
     * @param {string|number} telegramId - The unique identifier provided by Telegram.
     * @returns {Promise<Object|null>} The user object if found, otherwise null.
     */
    async getUser(telegramId) {
        try {
            const db = readDB();
            const user = db.users.find(user => user.telegramId === telegramId.toString());
            
            if (user) {
                // Migrate user data if needed
                const { user: updatedUser, needsUpdate } = await migrateUser(
                    user,
                    checkCustomIdExists,
                    checkReferralCodeExists
                );
                
                if (needsUpdate) {
                    const userIndex = db.users.findIndex(u => u.telegramId === telegramId.toString());
                    db.users[userIndex] = updatedUser;
                    writeDB(db);
                    return updatedUser;
                }
            }
            
            return user || null;
        } catch (error) {
            console.error('[JSONService] Error fetching user:', error.message);
            throw error;
        }
    }

    /**
     * Creates a new user record in the JSON database.
     * @param {string|number} telegramId - The unique identifier provided by Telegram.
     * @param {string} username - The user's Telegram username.
     * @param {string} [language='en'] - The user's preferred language code.
     * @param {string} [referralCode=null] - Optional referral code from another user.
     * @returns {Promise<Object>} The newly created user object with referral rewards info.
     */
    async createUser(telegramId, username, language = 'en', referralCode = null) {
        try {
            let referredBy = null;
            let referrerReward = 0;
            let referredReward = 0;

            // Generate unique IDs for new user
            const { customId, referralCode: newReferralCode } = await generateUserIds(
                checkCustomIdExists,
                checkReferralCodeExists
            );

            const db = readDB();
            const existingUser = db.users.find(user => user.telegramId === telegramId.toString());
            if (existingUser) {
                return { newUser: existingUser, referrerReward: 0, referredReward: 0 };
            }

            // Process referral if provided
            if (referralCode) {
                const referrerIndex = db.users.findIndex(user => user.referralCode === referralCode);
                if (referrerIndex !== -1) {
                    const referrer = db.users[referrerIndex];
                    // Validate: not self-referral
                    if (referrer.telegramId !== telegramId.toString()) {
                        // Validate: referrer hasn't reached max
                        const currentReferralCount = referrer.referralCount || 0;
                        if (currentReferralCount < REFERRAL_MAX_PER_USER) {
                            referredBy = referralCode;
                            referrerReward = REFERRAL_REWARD_REFERRER;
                            referredReward = REFERRAL_REWARD_REFERRED;

                            // Update referrer
                            referrer.referralCount = currentReferralCount + 1;
                            referrer.referralRewards = (referrer.referralRewards || 0) + referrerReward;
                            referrer.limitQuota = (referrer.limitQuota || 0) + referrerReward;

                            // Add to referral history (keep last 50)
                            if (!referrer.referralHistory) referrer.referralHistory = [];
                            referrer.referralHistory.unshift({
                                referredId: customId,
                                reward: referrerReward,
                                date: new Date()
                            });
                            if (referrer.referralHistory.length > 50) {
                                referrer.referralHistory = referrer.referralHistory.slice(0, 50);
                            }

                            db.users[referrerIndex] = referrer;
                        }
                    }
                }
            }

            const newUser = {
                telegramId: telegramId.toString(),
                isBanned: false,
                username: username || 'Unknown',
                customId: customId,
                limitQuota: 100 + referredReward, // Base 100 + referral bonus
                language: language,
                joinedAt: new Date(),
                // Referral fields
                referralCode: newReferralCode,
                referredBy: referredBy,
                referralCount: 0,
                referralRewards: 0,
                referralHistory: []
            };

            db.users.push(newUser);
            writeDB(db);

            console.log(`[JSONService] New user registered: ${username} (${newUser.customId})${referredBy ? ` referred by ${referredBy}` : ''}`);

            return { newUser, referrerReward, referredReward };
        } catch (error) {
            console.error('[JSONService] Error creating user:', error.message);
            throw error;
        }
    }

    /**
     * Updates an existing user's data in the JSON database.
     * @param {string|number} telegramId - The unique identifier provided by Telegram.
     * @param {Object} updateData - An object containing the specific fields to update.
     * @returns {Promise<Object|null>} The updated user object, or null if the user does not exist.
     */
    async updateUser(telegramId, updateData) {
        return withLock(async () => {
            try {
                const db = readDB();
                const userIndex = db.users.findIndex(user => user.telegramId === telegramId.toString());
            
                if (userIndex === -1) {
                    return null;
                }

                db.users[userIndex] = { ...db.users[userIndex], ...updateData };
                writeDB(db);

                return db.users[userIndex];
            } catch (error) {
                console.error('[JSONService] Error updating user:', error.message);
                throw error;
            }
        });
    }

    async changeQuota(telegramId, amount) {
        // Lock: serialize the whole read-modify-write window so two concurrent
        // spends of the last quota can't both succeed.
        return withLock(async () => {
            try {
                if (!Number.isFinite(amount)) {
                    throw new TypeError('Quota change must be a finite number');
                }

                const db = readDB();
                const userIndex = db.users.findIndex(user => user.telegramId === telegramId.toString());
                if (userIndex === -1) return null;

                const limitQuota = (Number(db.users[userIndex].limitQuota) || 0) + amount;
                if (limitQuota < 0) return null;

                db.users[userIndex] = { ...db.users[userIndex], limitQuota };
                writeDB(db);
                return db.users[userIndex];
            } catch (error) {
                console.error('[JSONService] Error changing user quota:', error.message);
                throw error;
            }
        });
    }

    /**
     * Deletes one or multiple users from the JSON database.
     * @param {string|number|Array<string|number>} telegramIds - A single ID or an array of Telegram IDs.
     * @returns {Promise<number>} The total count of deleted users.
     */
    async deleteUsers(telegramIds) {
        return withLock(async () => {
            try {
                const db = readDB();
                const idsToDelete = Array.isArray(telegramIds)
                    ? telegramIds.map(id => id.toString())
                    : [telegramIds.toString()];

                const initialLength = db.users.length;
                db.users = db.users.filter(user => !idsToDelete.includes(user.telegramId));
                writeDB(db);

                return initialLength - db.users.length;
            } catch (error) {
                console.error('[JSONService] Error deleting users:', error.message);
                throw error;
            }
        });
    }

    /**
     * Get referral stats for a user
     * @param {string|number} telegramId - The unique identifier provided by Telegram.
     * @returns {Promise<Object|null>} Referral stats object or null if user not found.
     */
    async getReferralStats(telegramId) {
        try {
            const user = await this.getUser(telegramId);
            if (!user) return null;

            return {
                referralCode: user.referralCode || `USER-${telegramId}`,
                referralCount: user.referralCount || 0,
                referralRewards: user.referralRewards || 0,
                referralHistory: user.referralHistory || [],
                maxReferrals: REFERRAL_MAX_PER_USER,
                rewardPerReferral: REFERRAL_REWARD_REFERRER,
                rewardForReferred: REFERRAL_REWARD_REFERRED
            };
        } catch (error) {
            console.error('[JSONService] Error getting referral stats:', error.message);
            throw error;
        }
    }

        /**
         * Get user by customId (referral code)
         * @param {string} customId - The custom ID (referral code)
         * @returns {Promise<Object|null>} User object or null if not found
         */
        async getUserByCustomId(customId) {
            try {
                const db = readDB();
                return db.users.find(user => user.customId === customId) || null;
            } catch (error) {
                console.error('[JSONService] Error fetching user by customId:', error.message);
                throw error;
            }
        }

                /**
                 * Get user by referralCode
                 * @param {string} referralCode - The referral code
                 * @returns {Promise<Object|null>} User object or null if not found
                 */
                async getUserByReferralCode(referralCode) {
                    try {
                        const db = readDB();
                        return db.users.find(user => user.referralCode === referralCode) || null;
                    } catch (error) {
                        console.error('[JSONService] Error fetching user by referralCode:', error.message);
                        throw error;
                    }
                }
}

module.exports = new JSONUserService();