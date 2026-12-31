const User = require('../models/UserMongo');
const { generateUserIds, migrateUser } = require('../../utils/idGenerator');

// Referral config from env with defaults
const REFERRAL_REWARD_REFERRER = parseInt(process.env.REFERRAL_REWARD_REFERRER) || 10;
const REFERRAL_REWARD_REFERRED = parseInt(process.env.REFERRAL_REWARD_REFERRED) || 5;
const REFERRAL_MAX_PER_USER = parseInt(process.env.REFERRAL_MAX_PER_USER) || 50;

/**
 * Check if customId exists in database
 * @param {string} customId - Custom ID to check
 * @returns {Promise<boolean>} True if exists
 */
async function checkCustomIdExists(customId) {
    const user = await User.findOne({ customId: customId });
    return !!user;
}

/**
 * Check if referralCode exists in database
 * @param {string} referralCode - Referral code to check
 * @returns {Promise<boolean>} True if exists
 */
async function checkReferralCodeExists(referralCode) {
    const user = await User.findOne({ referralCode: referralCode });
    return !!user;
}

/**
 * Migrate all existing users to new schema
 * @returns {Promise<number>} Number of users migrated
 */
async function migrateAllUsers() {
    const users = await User.find({});
    let migratedCount = 0;

    for (const user of users) {
        const { user: updatedUser, needsUpdate } = await migrateUser(
            user.toObject(),
            checkCustomIdExists,
            checkReferralCodeExists
        );
        
        if (needsUpdate) {
            await User.findByIdAndUpdate(user._id, updatedUser);
            migratedCount++;
        }
    }

    if (migratedCount > 0) {
        console.log(`[MongoService] Migrated ${migratedCount} users to new schema`);
    }

    return migratedCount;
}

class MongoUserService {
    /** Retrieves a user document from the database based on their Telegram ID.
     * Also migrates user data if needed.
     * * @param {string|number} telegramId - The unique identifier provided by Telegram.
     * @returns {Promise<Object|null>} The user document if found, otherwise null.
     */
    async getUser(telegramId) {
        try {
            const user = await User.findOne({ telegramId: telegramId.toString() });
            
            if (user) {
                // Migrate user data if needed
                const { user: updatedUser, needsUpdate } = await migrateUser(
                    user.toObject(),
                    checkCustomIdExists,
                    checkReferralCodeExists
                );
                
                if (needsUpdate) {
                    await User.findByIdAndUpdate(user._id, updatedUser);
                    return updatedUser;
                }
            }
            
            return user;
        } catch (error) {
            console.error('[MongoService] Error fetching user:', error.message);
            throw error;
        }
    }

    
    /** Creates a new user record in the database.
     * * @param {string|number} telegramId - The unique identifier provided by Telegram.
     * @param {string} username - The user's Telegram username.
     * @param {string} [language='id'] - The user's preferred language code.
     * @returns {Promise<Object>} The newly created user document.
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

            const existingUser = await User.findOne({ telegramId: telegramId.toString() });
            if (existingUser) {
                return { newUser: existingUser, referrerReward: 0, referredReward: 0 };
            }

            // Process referral if provided
            if (referralCode) {
                    const referrer = await User.findOne({ referralCode: referralCode });
                if (referrer) {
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

                            await referrer.save();
                        }
                    }
                }
            }

            const newUser = new User({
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
            });

            await newUser.save();
            console.log(`[MongoService] New user registered: ${username} (${newUser.customId})${referredBy ? ` referred by ${referredBy}` : ''}`);
            
            return { newUser, referrerReward, referredReward };
        } catch (error) {
            console.error('[MongoService] Error creating user:', error.message);
            throw error;
        }
    }

    /**
     * Updates an existing user's document using partial data.
     * * @param {string|number} telegramId - The unique identifier provided by Telegram.
     * @param {Object} updateData - An object containing the specific fields to update.
     * @returns {Promise<Object|null>} The updated user document, or null if the user does not exist.
     */
    async updateUser(telegramId, updateData) {
        try {
            // The { new: true } option ensures the method returns the document 
            // after the update has been applied, rather than the original document.
            return await User.findOneAndUpdate(
                { telegramId: telegramId.toString() },
                { $set: updateData },
                { new: true }
            );
        } catch (error) {
            console.error('[MongoService] Error updating user:', error.message);
            throw error;
        }
    }

    async changeQuota(telegramId, amount) {
        try {
            if (!Number.isFinite(amount)) {
                throw new TypeError('Quota change must be a finite number');
            }

            const filter = { telegramId: telegramId.toString() };
            if (amount < 0) filter.limitQuota = { $gte: -amount };

            return await User.findOneAndUpdate(
                filter,
                { $inc: { limitQuota: amount } },
                { new: true }
            );
        } catch (error) {
            console.error('[MongoService] Error changing user quota:', error.message);
            throw error;
        }
    }

    /**
     * Deletes one or multiple users from the database.
     * * @param {string|number|Array<string|number>} telegramIds - A single ID or an array of Telegram IDs.
     * @returns {Promise<number>} The total count of deleted documents.
     */
    async deleteUsers(telegramIds) {
        try {
            // Standardize the input into an array of strings for the MongoDB $in operator.
            const idsToDelete = Array.isArray(telegramIds) 
                ? telegramIds.map(id => id.toString()) 
                : [telegramIds.toString()];

            const result = await User.deleteMany({
                telegramId: { $in: idsToDelete }
            });

            return result.deletedCount;
        } catch (error) {
            console.error('[MongoService] Error deleting users:', error.message);
            throw error;
        }
    }

    /** Get referral stats for a user */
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
            console.error('[MongoService] Error getting referral stats:', error.message);
            throw error;
        }
    }

        /** Get user by customId (referral code) */
        async getUserByCustomId(customId) {
            try {
                return await User.findOne({ customId: customId });
            } catch (error) {
                console.error('[MongoService] Error fetching user by customId:', error.message);
                throw error;
            }
        }

                /** Get user by referralCode */
                async getUserByReferralCode(referralCode) {
                    try {
                        return await User.findOne({ referralCode: referralCode });
                    } catch (error) {
                        console.error('[MongoService] Error fetching user by referralCode:', error.message);
                        throw error;
                    }
                }
}

module.exports = new MongoUserService();