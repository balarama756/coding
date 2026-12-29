const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { canAccessConversation } = require('../utilities/conversationAccess');

test('conversation access requires both membership and message ownership by the conversation', () => {
    const conversation = { participants: [{ _id: 'alice' }], messages: ['message-1'] };
    assert.equal(canAccessConversation(conversation, 'alice', 'message-1'), true);
    assert.equal(canAccessConversation(conversation, 'bob', 'message-1'), false);
    assert.equal(canAccessConversation(conversation, 'alice', 'another-message'), false);
    assert.equal(canAccessConversation(conversation, null), false);
});

function loadHandler(name, conversation, messageModel) {
    const exported = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../socketHandlers', name), 'utf8'), {
        module: exported,
        console,
        require: dependency => {
            if (dependency.includes('conversationAccess')) return { canAccessConversation };
            if (dependency.endsWith('/Message')) return messageModel;
            if (dependency.endsWith('/Conversation')) return {
                findById: () => ({ populate: async () => conversation }),
            };
            throw new Error(`Unexpected dependency: ${dependency}`);
        },
    });
    return exported.exports;
}

for (const name of ['deleteMessageHandler.js', 'reactToMessageHandler.js', 'markSeenHandler.js']) {
    test(`${name} rejects a forged userId before writing messages`, async () => {
        let writes = 0;
        const model = new Proxy({}, { get: () => async () => { writes++; } });
        const handler = loadHandler(name, { participants: [{ _id: 'alice' }], messages: ['m1'] }, model);
        const events = [];
        await handler({ user: { userId: 'bob' }, emit: (...args) => events.push(args) }, {
            conversationId: 'c1', messageId: 'm1', userId: 'alice', deleteForEveryone: true,
        }, {});
        assert.equal(writes, 0);
        assert.equal(events[0][0], 'error');
    });
}

test('delete-for-everyone filters by authenticated author', async () => {
    let filter;
    const handler = loadHandler('deleteMessageHandler.js', {
        participants: [{ _id: 'alice' }], messages: ['m1'],
    }, { findOneAndUpdate: async value => { filter = value; return null; } });
    await handler({ user: { userId: 'alice' }, emit: () => {} }, {
        conversationId: 'c1', messageId: 'm1', userId: 'bob', deleteForEveryone: true,
    }, {});
    assert.equal(filter.author, 'alice');
    assert.equal(filter._id, 'm1');
});
