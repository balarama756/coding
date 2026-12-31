const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const decode = value => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const utf8 = value => new TextEncoder().encode(value);
const curve = { name: 'ECDH', namedCurve: 'P-256' };
const options = (id, pub, iv) => ({ name: 'AES-GCM', iv, additionalData: utf8(JSON.stringify(['chati-v1', id, pub])) });
const wrappingKey = code => crypto.subtle.importKey('raw', decode(code), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function prepareBackup(id) {
    const pair = await crypto.subtle.generateKey(curve, true, ['deriveKey']);
    const publicKey = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.publicKey));
    const code = encode(crypto.getRandomValues(new Uint8Array(32)));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const raw = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
    try {
        const ciphertext = await crypto.subtle.encrypt(options(id, publicKey, iv), await wrappingKey(code), raw);
        return { code, publicKey, backup: ['v1', encode(iv), encode(ciphertext)].join('.') };
    } finally { raw.fill(0); }
}

export async function unlockBackup(id, { backup, publicKey }, code) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(code) || encode(decode(code)) !== code) throw Error('Invalid code');
    const [version, iv, ciphertext] = backup.split('.');
    if (version !== 'v1') throw Error('Unsupported backup');
    const raw = new Uint8Array(await crypto.subtle.decrypt(options(id, publicKey, decode(iv)),
        await wrappingKey(code), decode(ciphertext)));
    try {
        const privateKey = await crypto.subtle.importKey('pkcs8', raw, curve, false, ['deriveKey']);
        return { privateKey, publicKeyJwk: publicKey };
    } finally { raw.fill(0); }
}

export async function answerRotation(id, privateKey, challenge) {
    const peer = await crypto.subtle.importKey('jwk', challenge.publicKey, curve, false, []);
    const key = await crypto.subtle.deriveKey({ name: 'ECDH', public: peer }, privateKey,
        { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const bytes = await crypto.subtle.decrypt({
        name: 'AES-GCM', iv: decode(challenge.iv), additionalData: utf8('chati-rotate-v1:' + id),
    }, key, decode(challenge.ciphertext));
    return new TextDecoder().decode(bytes);
}
