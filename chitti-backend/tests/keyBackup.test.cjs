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
