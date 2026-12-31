const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../Models/User');
const { once } = require('node:events');

test('recovery requires the emailed token, consumes it once and revokes old sessions', async t => {
    process.env.CLIENT_URL = 'https://chat.example.com';
    process.env.PASSWORD_INTEGRITY_KEY = 'i'.repeat(48);
    process.env.TOKEN_KEY = 's'.repeat(48);
    const email = 'member@example.com';
    const user = new User({ email, verified: true, passwordIntegrity: 'mismatch' });
    const messages = [];
    require('../services/mailer');
    require.cache[require.resolve('../services/mailer')].exports = async msg => messages.push(msg);
    const { Device } = require('../utilities/devices');
    let session;
    Device.create = async value => { session = value; };
    Device.findOne = async filter => filter._id === session._id ? session : null;
    const app = require('../app');
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const post = (route, data) => fetch('http://127.0.0.1:' + server.address().port + '/auth/' + route, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    User.findOneAndUpdate = async (filter, update) => {
        if (filter.email !== email || filter.verified !== true) return null;
        Object.assign(user, update.$set);
        return user;
    };
    const matches = filter => filter.resetDigest === user.resetDigest && user.resetExpires > filter.resetExpires.$gt;
    User.findOne = filter => ({ select: async () => filter.email === email || matches(filter) ? user : null });
    User.updateOne = async (filter, update) => {
        if (!matches(filter)) return { modifiedCount: 0 };
        Object.assign(user, update.$set);
        user.sessionVersion += update.$inc.sessionVersion;
        for (const key of Object.keys(update.$unset)) user[key] = undefined;
        return { modifiedCount: 1 };
    };
    const unknown = await post('forgot-password', { email: 'unknown@example.com' });
    const known = await post('forgot-password', { email });
    assert.deepEqual(await unknown.json(), await known.json());
    assert.equal(messages.length, 1);
    assert.equal(messages[0].email, email);
    const token = new URL(messages[0].resetLink).hash.slice(1);
    assert.notEqual(user.resetDigest, token);
    const password = 'a new long password';
    const reset = () => post('reset-password', { token, password });
    const expires = user.resetExpires;
    user.resetExpires = new Date(0);
    assert.equal((await reset()).status, 400);
    user.resetExpires = expires;
    assert.equal((await post('reset-password', { token, password: 'short' })).status, 400);
    assert.equal((await reset()).status, 200);
    assert.equal((await reset()).status, 400);
    assert.equal(user.verifyPasswordIntegrity(), true);
    const loggedIn = await (await post('login', { email, password })).json();
    assert.equal(jwt.verify(loggedIn.token, process.env.TOKEN_KEY).version, 1);
    User.findById = async () => user;
    const socketAuth = require('../middleware/authSocket');
    const old = jwt.sign({ userId: user.id, version: 0 }, process.env.TOKEN_KEY);
    const check = token => new Promise(resolve => socketAuth({ handshake: { auth: { token } } }, resolve));
    assert.equal((await check(old)).message, 'NOT_AUTHORIZED');
    assert.equal(await check(loggedIn.token), undefined);
});
