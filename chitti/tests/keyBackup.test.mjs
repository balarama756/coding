import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareBackup, unlockBackup } from '../src/utils/keyBackup.js';
import { deriveSharedAesKey, encryptText, decryptText } from '../src/utils/e2ee.js';

globalThis.window = { crypto: globalThis.crypto };
test('two independently restored devices read the same direct chat', async () => {
    const alice = await prepareBackup('alice');
    const bob = await prepareBackup('bob');
    const uploaded = { publicKey: alice.publicKey, backup: alice.backup };
    const first = await unlockBackup('alice', uploaded, alice.code);
    const second = await unlockBackup('alice', uploaded, alice.code);
    const peer = await unlockBackup('bob', bob, bob.code);
    assert.equal(second.privateKey.extractable, false);
    const a = await deriveSharedAesKey(first.privateKey, bob.publicKey);
    const b = await deriveSharedAesKey(second.privateKey, bob.publicKey);
    const c = await deriveSharedAesKey(peer.privateKey, alice.publicKey);
    const text = await encryptText('hello', a);
    assert.equal(await decryptText(text, c), 'hello');
    assert.equal(await decryptText(text, b), 'hello');
    const old = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    assert.equal(await decryptText(await encryptText('history', old), [b,old]), 'history');
    assert.notEqual(await decryptText(text,old), 'hello');
    await assert.rejects(unlockBackup('alice', uploaded, bob.code));
    await assert.rejects(unlockBackup('bob', uploaded, alice.code));
    await assert.rejects(unlockBackup('alice', {...uploaded,publicKey:bob.publicKey}, alice.code));
    await assert.rejects(unlockBackup('alice', {...uploaded,backup:uploaded.backup+'AA'}, alice.code));
});
