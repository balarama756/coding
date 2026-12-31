const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../Models/User');
const { validateKeys, validPassword } = require('../utilities/authConfig');
const { canMigrate } = require('../utilities/migrateIntegrity');
const old = 'a'.repeat(48);
const fresh = 'b'.repeat(48);
test('startup rejects missing or reused keys', () => {
    assert.throws(() => validateKeys({ TOKEN_KEY: old }));
    assert.throws(() => validateKeys({ TOKEN_KEY: old, PASSWORD_INTEGRITY_KEY: old }));
    validateKeys({ TOKEN_KEY: old, PASSWORD_INTEGRITY_KEY: fresh });
});
test('integrity survives JWT rotation and migration rejects altered records', () => {
    process.env.PASSWORD_INTEGRITY_KEY = old;
    const user = new User({ password: 'stored hash' });
    user.passwordIntegrity = user.computePasswordIntegrity();
    process.env.PASSWORD_INTEGRITY_KEY = fresh;
    assert.equal(user.verifyPasswordIntegrity(), false);
    assert.equal(canMigrate(user, old), true);
    assert.equal(canMigrate(user, fresh), false);
    user.passwordIntegrity = user.computePasswordIntegrity();
    process.env.TOKEN_KEY = 'c'.repeat(48);
    assert.equal(user.verifyPasswordIntegrity(), true);
    user.password = 'changed';
    assert.equal(user.verifyPasswordIntegrity(), false);
    assert.equal(canMigrate(user, fresh), false);
    user.passwordIntegrity = undefined;
    assert.equal(user.verifyPasswordIntegrity(), false);
});
test('new passwords respect length and bcrypt byte limits', () => {
    assert.equal(validPassword('short'), false);
    assert.equal(validPassword('x'.repeat(15)), true);
    assert.equal(validPassword('x'.repeat(73)), false);
});
