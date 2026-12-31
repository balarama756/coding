const crypto = require('node:crypto');
const mongoose = require('mongoose');
const User = require('../Models/User');
const { validateKeys } = require('./authConfig');

function canMigrate(user, oldKey) {
    if (!oldKey || !user.password || !/^[a-f0-9]{64}$/.test(user.passwordIntegrity || '')) return false;
    const expected = crypto.createHmac('sha256', oldKey)
        .update(user._id.toString() + ':' + user.password).digest();
    return crypto.timingSafeEqual(expected, Buffer.from(user.passwordIntegrity, 'hex'));
}

async function migrate() {
    require('dotenv').config({ path: './config.env' });
    validateKeys(process.env);
    const oldKey = process.env.LEGACY_INTEGRITY_KEY;
    if (!oldKey || oldKey === process.env.PASSWORD_INTEGRITY_KEY || oldKey === process.env.TOKEN_KEY)
        throw Error('Use a distinct trusted legacy key');
    const apply = process.argv.includes('--apply');
    const counts = { apply, current: 0, eligible: 0, skipped: 0, updated: 0 };
    await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
    for await (const user of User.find().select('_id password passwordIntegrity').cursor()) {
        if (user.verifyPasswordIntegrity()) { counts.current++; continue; }
        if (!canMigrate(user, oldKey)) { counts.skipped++; continue; }
        counts.eligible++;
        if (apply) {
            const result = await User.updateOne({
                _id: user._id, password: user.password, passwordIntegrity: user.passwordIntegrity
            }, { $set: { passwordIntegrity: user.computePasswordIntegrity() } });
            counts.updated += result.modifiedCount;
        }
    }
    console.log(counts);
}

module.exports = { canMigrate };
if (require.main === module) migrate().catch(() => {
    console.error('Migration stopped. Check the database and three distinct keys. Preview again before retrying.');
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());
