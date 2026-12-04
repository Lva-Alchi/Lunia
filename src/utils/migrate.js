/**
 * Migration script to update existing users with new unique IDs
 * Run this once after deploying the new referral system
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { generateUserIds, migrateUser } = require('./idGenerator');

const DB_PATH = path.join(__dirname, '..', '..', 'database.json');

function readDB() {
    try {
        const data = fs.readFileSync(DB_PATH, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        console.error('Error reading database:', error.message);
        return { users: [] };
    }
}

function writeDB(data) {
    try {
        fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
    } catch (error) {
        console.error('Error writing database:', error.message);
        throw error;
    }
}

async function checkCustomIdExists(customId) {
    const db = readDB();
    return db.users.some(user => user.customId === customId);
}

async function checkReferralCodeExists(referralCode) {
    const db = readDB();
    return db.users.some(user => user.referralCode === referralCode);
}

async function migrate() {
    console.log('Starting migration...');
    
    const db = readDB();
    let migratedCount = 0;

    for (let i = 0; i < db.users.length; i++) {
        const { user: updatedUser, needsUpdate } = await migrateUser(
            db.users[i],
            checkCustomIdExists,
            checkReferralCodeExists
        );
        
        if (needsUpdate) {
            console.log(`Migrating user: ${db.users[i].telegramId} (${db.users[i].username})`);
            console.log(`  Old customId: ${db.users[i].customId} -> New: ${updatedUser.customId}`);
            console.log(`  Old referralCode: ${db.users[i].referralCode} -> New: ${updatedUser.referralCode}`);
            db.users[i] = updatedUser;
            migratedCount++;
        }
    }

    if (migratedCount > 0) {
        writeDB(db);
        console.log(`\n✅ Migration complete! Migrated ${migratedCount} users.`);
    } else {
        console.log('\n✅ No migration needed - all users already have new IDs.');
    }
}

migrate().catch(console.error);