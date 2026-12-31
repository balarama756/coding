import test from 'node:test'
import assert from 'node:assert/strict'
import { newDeviceIdentity, encryptedHistory } from '../src/utils/linkDevice.js'
import { deviceText, deriveSharedAesKey, decryptText } from '../src/utils/e2ee.js'
import { compactDecrypt } from 'jose'

globalThis.window = { crypto: globalThis.crypto }
test('phone, laptop and peer can read device copies in both directions; a removed device cannot read new copies', async () => {
  const laptop = await newDeviceIdentity(), phone = await newDeviceIdentity(), peer = await newDeviceIdentity()
  const keys = [laptop, phone, peer]
  for(const current of keys) {
    const text = await deviceText('hello', {current},keys.map(k=>k.publicKeyJwk))
    for (const identity of keys) assert.equal(await decryptText(text,{identities:[identity]}),'hello')
  }
  const send = await deriveSharedAesKey(laptop.privateKey,peer.publicKeyJwk)
  const later = await deviceText('after logout',{current:laptop,send},[laptop.publicKeyJwk,peer.publicKeyJwk])
  assert.notEqual(await decryptText(later,await deriveSharedAesKey(phone.privateKey,peer.publicKeyJwk)), 'after logout')
  const history = await encryptedHistory({},[],phone.publicKeyJwk)
  assert.equal(new TextDecoder().decode((await compactDecrypt(history,phone.privateKey)).plaintext),'{}')
  await assert.rejects(compactDecrypt(history,peer.privateKey))
})

test('a linked browser opens transferred history without the original private key', async t => {
  const { conversationKeys, encryptText } = await import('../src/utils/e2ee.js')
  const laptop = await newDeviceIdentity(), phone = await newDeviceIdentity(), peer = await newDeviceIdentity()
  const records = new Map()
  // Emulate isolated browser stores, while using the real Web Crypto implementation.
  const request = result => {
    const req = {result}
    queueMicrotask(()=>req.onsuccess())
    return req
  }
  globalThis.indexedDB = {open:()=>request({transaction:()=>({
    objectStore:()=>({get:key=>request(records.get(JSON.stringify(key)))})
  })})}
  t.after(()=>{delete globalThis.indexedDB})
  records.set(JSON.stringify('alice'),laptop)
  const account = {_id:'alice',publicKey:laptop.publicKeyJwk}
  const peerUser = {_id:'bob',publicKey:peer.publicKeyJwk}
  const aes = await deriveSharedAesKey(laptop.privateKey,peer.publicKeyJwk)
  const content = await encryptText('old conversation',aes)
  const deleted = await encryptText('deleted',aes)
  const history = await encryptedHistory(account,[{_id:'one',participants:[account,peerUser],
    messages:[{content},{content:deleted,deletedFor:['alice']}]}],phone.publicKeyJwk)
  records.clear()
  records.set(JSON.stringify(['alice',phone.publicKeyJwk]),{...phone,history})
  const {read} = await conversationKeys('alice',account.publicKey,peerUser.publicKey,[],[],phone.publicKeyJwk)
  assert.equal(await decryptText(content,read),'old conversation')
  assert.notEqual(await decryptText(deleted,read),'deleted')
})
