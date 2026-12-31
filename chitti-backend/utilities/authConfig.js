function validateKeys({ TOKEN_KEY, PASSWORD_INTEGRITY_KEY }) {
    if (![TOKEN_KEY, PASSWORD_INTEGRITY_KEY].every(key =>
        typeof key === 'string' && Buffer.byteLength(key.trim()) >= 32
    ) || TOKEN_KEY === PASSWORD_INTEGRITY_KEY) {
        throw Error('Set independent TOKEN_KEY and PASSWORD_INTEGRITY_KEY secrets of at least 32 bytes each.');
    }
}

function validPassword(value) {
    return typeof value === 'string' && [...value].length >= 15 && Buffer.byteLength(value) <= 72;
}

module.exports = { validateKeys, validPassword };
