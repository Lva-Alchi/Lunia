const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    telegramId: { type: String, required: true, unique: true },
    isBanned: { type: Boolean, default: false },
    username: { type: String, default: 'Unknown' },
    customId: { type: String, default: '' },
    limitQuota: { type: Number, default: 100 },
    language: { type: String, default: 'id' },
    joinedAt: { type: Date, default: Date.now },
    // Referral fields
    referralCode: { type: String, default: '' },
    referredBy: { type: String, default: null },
    referralCount: { type: Number, default: 0 },
    referralRewards: { type: Number, default: 0 },
    referralHistory: [{
        referredId: { type: String },
        reward: { type: Number },
        date: { type: Date, default: Date.now }
    }]
});

module.exports = mongoose.model('User', userSchema);