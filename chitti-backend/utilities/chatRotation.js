const { randomBytes, createHash, webcrypto: { subtle } } = require('node:crypto');
const curve = { name: 'ECDH', namedCurve: 'P-256' };

// Bind a single-use authorization to this account and the exact replacement.
function proofDigest(id, previous, publicKey, backup, proof) {
    return createHash('sha256').update(JSON.stringify([String(id), previous, publicKey, backup, proof])).digest('hex');
}

async function challengeFor(id, previous, publicKey, backup) {
    const recipient = await subtle.importKey('jwk', JSON.parse(previous), curve, false, []);
    const ephemeral = await subtle.generateKey(curve, false, ['deriveKey']);
    const key = await subtle.deriveKey({ name: 'ECDH', public: recipient }, ephemeral.privateKey,
        { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const iv = randomBytes(12);
    const proof = randomBytes(32).toString('base64url');
    const ciphertext = await subtle.encrypt({
        name: 'AES-GCM', iv, additionalData: Buffer.from('chati-rotate-v1:' + id),
    }, key, Buffer.from(proof));
    return {
        digest: proofDigest(id, previous, publicKey, backup, proof),
        challenge: {
            publicKey: await subtle.exportKey('jwk', ephemeral.publicKey),
            iv: iv.toString('base64url'), ciphertext: Buffer.from(ciphertext).toString('base64url'),
        },
    };
}
module.exports = { challengeFor, proofDigest };
