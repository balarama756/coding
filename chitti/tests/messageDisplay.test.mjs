import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { displayMessageText, messagePreview, searchLocalMessages } from '../src/utils/messageDisplay.js';
import { decryptText, encryptText } from '../src/utils/e2ee.js';

test('previews never expose stored encrypted payloads', () => {
    assert.equal(displayMessageText('E2EE::encoded::payload'), 'Encrypted message');
    assert.equal(messagePreview({ type: 'Text', content: 'E2EE::encoded::payload' }), 'Encrypted message');
    assert.equal(displayMessageText('ordinary message'), 'ordinary message');
});

test('previews distinguish empty chats, deleted messages and attachments', () => {
    assert.equal(messagePreview(null), 'Start a conversation');
    assert.equal(messagePreview({ type: 'Audio' }), 'Voice message');
    assert.equal(messagePreview({ type: 'Document' }), 'Document');
    assert.equal(messagePreview({ content: 'secret', deletedFor: ['me'] }, 'me'), 'Message deleted');
});

test('local search excludes deleted and unavailable encrypted messages', () => {
    const messages = [
        { _id: '1', content: 'Hello WORLD' },
        { _id: '2', content: 'world', _deleted: true },
        { _id: '3', content: 'world', deletedFor: ['me'] },
        { _id: '4', content: 'E2EE::world::payload' },
        { _id: '5', type: 'Audio' },
    ];
    assert.deepEqual(searchLocalMessages(messages, ' WORLD ', 'me').map(m => m._id), ['1']);
    assert.deepEqual(searchLocalMessages(messages, '  ', 'me'), []);
    assert.deepEqual(searchLocalMessages(messages, 'absent', 'me'), []);
});

test('existing text encryption interoperates with local decryption', async () => {
    globalThis.window = { crypto: webcrypto };
    const key = await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const original = 'Hello — నమస్తే 👋';
    const payload = await encryptText(original, key);
    assert.equal(await decryptText(payload, key), original);
    assert.notEqual(await decryptText(payload, null), payload);
    assert.equal(await decryptText('E2EE::malformed', key), 'Encrypted message (invalid format)');
    assert.equal(await decryptText('Legacy plaintext', key), 'Legacy plaintext');
});
