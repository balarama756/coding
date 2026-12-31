import { CompactEncrypt } from 'jose'
import { conversationKeys, decryptText, isEncryptedPayload } from './e2ee.js'

export async function newDeviceIdentity() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey', 'deriveBits'])
  return { privateKey: pair.privateKey, publicKeyJwk: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.publicKey)) }
}

export async function encryptedHistory(user, chats, publicKey) {
  const entries = chats.filter(c => !c.isGroup).flatMap(chat =>
    (chat.messages || []).filter(m => isEncryptedPayload(m.content) && !m.deletedFor?.includes(user._id) && !m._deleted)
      .map(message => ({ chat, message })))
    .sort((a,b) => new Date(b.message.createdAt) - new Date(a.message.createdAt)).slice(0,100)
  const keys = new Map()
  const history = {}
  const encoder = new TextEncoder()
  for (const { chat, message } of entries) {
    const peer = chat.participants.find(p => p._id !== user._id)
    if (!peer?.publicKey) continue
    if (!keys.has(chat._id)) keys.set(chat._id, await conversationKeys(user._id, user.publicKey,
      peer.publicKey, peer.previousPublicKeys, user.previousPublicKeys))
    const text = await decryptText(message.content, keys.get(chat._id).read)
    if (!text || text.includes('Encrypted message (') || isEncryptedPayload(text)) continue
    history[message.content] = text
    if (encoder.encode(JSON.stringify(history)).length > 280000) {
      delete history[message.content]
      break
    }
  }
  const target = await crypto.subtle.importKey('jwk', JSON.parse(publicKey), {name:'ECDH', namedCurve:'P-256'}, false, [])
  return new CompactEncrypt(encoder.encode(JSON.stringify(history)))
    .setProtectedHeader({ alg:'ECDH-ES', enc:'A256GCM' }).encrypt(target)
}
