const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../Models/User');
const Conversation = require('../Models/Conversation');
const controller = require('../controllers/userController');
const { generateKeyPairSync } = require('node:crypto');
const publicKey = () => JSON.stringify(generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'}));

test('registration and backup creation cannot overwrite a registered backup', async () => {
    const user = new User({ password: 'hash', publicKey: publicKey() });
    user.verifyPasswordIntegrity = () => true;
    user.correctPassword = async value => value === 'correct';
    const body = { publicKey: publicKey(), previous: user.publicKey, password: 'wrong',
        backup: 'v1.'+'A'.repeat(16)+'.'+'B'.repeat(145) };
    const run = handler => new Promise((resolve,reject) => {
        handler({ user, body, app:{get:()=>null} }, {
            status(status) { this.code=status; return this; },
            json() { resolve(this.code || 200); }
        }, reject);
    });
    User.findById = () => ({select:async()=>user});
    User.findOneAndUpdate = filter => {
        assert.equal(filter.publicKey, null);
        assert.equal(filter.keyBackup, null);
        return {select:async()=>null};
    };
    Conversation.distinct = async () => [];
    User.updateOne = async (filter, change) => {
        assert.equal(filter.keyBackup, null);
        assert.equal(filter.publicKey, body.previous);
        assert.equal(change.$addToSet.previousPublicKeys, body.previous);
        if (user.keyBackup) return {modifiedCount:0};
        Object.assign(user, change.$set);
        return {modifiedCount:1};
    };
    assert.equal(await run(controller.updatePublicKey),409);
    assert.equal(await run(controller.createKeyBackup),403);
    body.password='correct';
    assert.equal(await run(controller.createKeyBackup),200);
    assert.equal(await run(controller.createKeyBackup),409);
});

test('stale direct texts are rejected and current messages fan out to both account rooms', async () => {
    const Message = require('../Models/Message');
    const send = require('../socketHandlers/newMessageHandler');
    require('../utilities/devices').Device.find = async () => [];
    const rooms = [];
    Conversation.findById = async () => ({ participants:['a','b'], messages:[], save:async()=>{} });
    User.find = () => ({select:async()=>[{id:'a',publicKey:'first'},{id:'b',publicKey:'second'}]});
    const message = {type:'Text', content:'E2EE::test::test'};
    Message.create = async () => ({_id:'message'});
    Message.findById = () => ({populate:async()=>message});
    const socket = {user:{userId:'a'},emit:()=>{}};
    const io = {to: ids => ({emit:()=>rooms.push(...ids)})};
    const data = {message,conversationId:'conv',senderKey:'first',peerKey:'outdated'};
    let response;
    await send(socket,data,io,result=>{response=result});
    assert.equal(response.stale,true);
    assert.equal(rooms.length,0);
    data.peerKey = 'second';
    await send(socket,data,io,result=>{response=result});
    assert.equal(response.sent,true);
    assert.deepEqual(rooms,['account:a','account:b']);
});

test('replacement requires the linked key and password, consumes proof once and links a second browser', async () => {
    const { prepareBackup, unlockBackup, answerRotation } = await import('../../chitti/src/utils/keyBackup.js');
    const user = new User({ password: 'stored' });
    const original = await prepareBackup(user.id);
    const next = await prepareBackup(user.id);
    const laptop = await unlockBackup(user.id, original, original.code);
    user.publicKey = original.publicKey;
    user.keyBackup = original.backup;
    user.verifyPasswordIntegrity = () => true;
    user.correctPassword = async p => p === 'correct';
    User.findById = () => ({ select: async () => user });
    User.updateOne = async (filter, change) => {
        if (filter.publicKey !== user.publicKey || !user.keyBackup) return { modifiedCount: 0 };
        if (change.$addToSet) {
            if (filter.rotationDigest !== user.rotationDigest ||
                !(user.rotationExpires > filter.rotationExpires.$gt)) return { modifiedCount: 0 };
            assert.equal(change.$addToSet.previousPublicKeys, original.publicKey);
            for (const key of Object.keys(change.$unset)) user[key] = undefined;
        }
        Object.assign(user, change.$set);
        return { modifiedCount: 1 };
    };
    Conversation.distinct = async () => [];
    const body = { previous: original.publicKey, publicKey: next.publicKey, backup: next.backup };
    const run = handler => new Promise((resolve, reject) => {
        handler({ user, body, app: { get: () => null } }, {
            set() { return this; },
            status(code) { this.code = code; return this; },
            json(data) { resolve({ code: this.code || 200, data }); }
        }, reject);
    });
    const challenge = (await run(controller.rotationChallenge)).data;
    const other = await unlockBackup(user.id, next, next.code);
    await assert.rejects(answerRotation(user.id, other.privateKey, challenge));
    body.proof = await answerRotation(user.id, laptop.privateKey, challenge);
    body.password = 'wrong';
    assert.equal((await run(controller.replaceKeyBackup)).code, 403);
    body.password = 'correct';
    body.backup = original.backup;
    assert.equal((await run(controller.replaceKeyBackup)).code, 409);
    body.backup = next.backup;
    user.rotationExpires = new Date(0);
    assert.equal((await run(controller.replaceKeyBackup)).code, 409);
    assert.equal(user.keyBackup, original.backup);
    body.proof = await answerRotation(user.id, laptop.privateKey, (await run(controller.rotationChallenge)).data);
    assert.equal((await run(controller.replaceKeyBackup)).code, 200);
    assert.equal(user.rotationDigest, undefined);
    assert.equal((await run(controller.replaceKeyBackup)).code, 409);
    const uploaded = { publicKey: user.publicKey, backup: user.keyBackup };
    await assert.rejects(unlockBackup(user.id, uploaded, original.code));
    const phone = await unlockBackup(user.id, uploaded, next.code);
    assert.equal(phone.publicKeyJwk, next.publicKey);
    assert.equal(phone.privateKey.extractable, false);
});

test('emergency reset replaces lost backup with password and confirmation without original key proof', async () => {
    const { prepareBackup, unlockBackup } = await import('../../chitti/src/utils/keyBackup.js');
    const user = new User({ password: 'stored' });
    const original = await prepareBackup(user.id);
    const fresh = await prepareBackup(user.id);
    user.publicKey = original.publicKey;
    user.keyBackup = original.backup;
    user.verifyPasswordIntegrity = () => true;
    user.correctPassword = async p => p === 'correct';
    User.findById = () => ({ select: async () => user });
    User.updateOne = async (filter, change) => {
        if (filter.publicKey !== user.publicKey || !user.keyBackup) return { modifiedCount: 0 };
        assert.equal(change.$addToSet.previousPublicKeys, original.publicKey);
        Object.assign(user, change.$set);
        return { modifiedCount: 1 };
    };
    Conversation.distinct = async () => [];
    const body = { previous: original.publicKey, publicKey: fresh.publicKey, backup: fresh.backup, password: 'correct' };
    const run = () => new Promise((resolve, reject) => {
        controller.resetKeyBackup({ user, body, app: { get: () => null } }, {
            status(code) { this.code = code; return this; },
            json(data) { resolve({ code: this.code || 200, data }); }
        }, reject);
    });
    assert.equal((await run()).code, 400);
    body.confirmReset = true;
    body.password = 'wrong';
    assert.equal((await run()).code, 403);
    body.password = 'correct';
    assert.equal((await run()).code, 200);
    assert.equal(user.publicKey, fresh.publicKey);
    assert.equal(user.keyBackup, fresh.backup);
    await assert.rejects(unlockBackup(user.id, { publicKey: user.publicKey, backup: user.keyBackup }, original.code));
    const unlocked = await unlockBackup(user.id, { publicKey: user.publicKey, backup: user.keyBackup }, fresh.code);
    assert.equal(unlocked.publicKeyJwk, fresh.publicKey);
});
