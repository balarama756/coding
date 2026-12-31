const DB_NAME = 'chitti_e2ee';
const STORE_NAME = 'keys';
const E2EE_PREFIX = 'E2EE::';

const openKeyDb = () =>
    new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });

export const getStoredKeys = async (userId) => {
    const db = await openKeyDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(userId);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
    });
};

export const saveStoredKeys = async (userId, record) => {
    const db = await openKeyDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).put(record, userId);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        req.onerror = () => reject(req.error);
    });
};

const toBase64 = (buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
};

const fromBase64 = (base64) => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
};

/**
 * Ensures the logged-in user has an ECDH P-256 key pair in IndexedDB.
 * Returns { privateKey, publicKeyJwk }.
 */
export const ensureUserKeyPair = async (userId) => {
    if (!userId || !window.crypto?.subtle) return null;

    const existing = await getStoredKeys(userId);
    if (existing?.privateKey && existing?.publicKeyJwk) {
        return existing;
    }

    const keyPair = await window.crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveKey']
    );

    const exportedPublic = await window.crypto.subtle.exportKey('jwk', keyPair.publicKey);
    const record = {
        privateKey: keyPair.privateKey,
        publicKeyJwk: JSON.stringify(exportedPublic),
    };

    await saveStoredKeys(userId, record);
    return record;
};

export const getPrivateKey = async (userId) => {
    if (!userId || !window.crypto?.subtle) return null;
    const existing = await getStoredKeys(userId);
    return existing?.privateKey || null;
};

/**
 * Derives a shared 256-bit AES-GCM key from our privateKey and recipient's publicKey JWK string.
 */
export const deriveSharedAesKey = async (myPrivateKey, theirPublicKeyJwk) => {
    if (!myPrivateKey || !theirPublicKeyJwk || !window.crypto?.subtle) return null;
    const jwk = typeof theirPublicKeyJwk === 'string'
        ? JSON.parse(theirPublicKeyJwk)
        : theirPublicKeyJwk;

    const theirPublicKey = await window.crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        []
    );

    return window.crypto.subtle.deriveKey(
        { name: 'ECDH', public: theirPublicKey },
        myPrivateKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
};

export const isEncryptedPayload = (text) =>
    typeof text === 'string' && text.startsWith(E2EE_PREFIX);

export const encryptText = async (plainText, aesKey) => {
    if (!aesKey || !plainText) return plainText;
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plainText);
    const cipherBuffer = await window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        aesKey,
        encoded
    );
    return `${E2EE_PREFIX}${toBase64(iv)}::${toBase64(cipherBuffer)}`;
};

export const decryptText = async (payload, aesKey) => {
    if (!isEncryptedPayload(payload)) return payload;
    if (!aesKey) return '🔒 Encrypted message';

    try {
        const parts = payload.slice(E2EE_PREFIX.length).split('::');
        if (parts.length !== 2) return 'Encrypted message (invalid format)';
        const iv = fromBase64(parts[0]);
        const cipherBytes = fromBase64(parts[1]);

        for (const key of Array.isArray(aesKey) ? aesKey : [aesKey]) {
            try {
                const plainBuffer = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
                return new TextDecoder().decode(plainBuffer);
            } catch { /* Older messages may use a previous key pair. */ }
        }
        return 'Encrypted message (open the original browser or restore your chat key)';
    } catch {
        return '🔒 Encrypted message (key unavailable on this device)';
    }
};

export const hashPin = async (pin) => {
    const encoded = new TextEncoder().encode(pin);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return toBase64(digest);
};

// Keep the legacy userId entry intact. Restored keys have their own slots.
export const slot = (id, publicKey) => [id, publicKey];
export async function localIdentity(id, publicKey) {
    if (!id || !publicKey) return null;
    const current = await getStoredKeys(slot(id, publicKey));
    if (current) return current;
    const legacy = await getStoredKeys(id);
    return legacy?.publicKeyJwk === publicKey ? legacy : null;
}

export async function conversationKeys(id, ownPublic, peerPublic, previous = []) {
    if (!id || !peerPublic) return { send: null, read: [] };
    const current = await localIdentity(id, ownPublic);
    const legacy = await getStoredKeys(id);
    const read = [];
    let send = null;
    for (const identity of [current, legacy?.publicKeyJwk !== current?.publicKeyJwk ? legacy : null]) {
        if (!identity) continue;
        for (const pub of new Set([peerPublic, ...previous])) {
            try {
                const key = await deriveSharedAesKey(identity.privateKey, pub);
                if (key) read.push(key);
                if (identity === current && peerPublic === pub) send = key;
            } catch { /* Ignore malformed historical public keys. */ }
        }
    }
    return { send, read };
}
