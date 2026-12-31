const test = require('node:test');
const assert = require('node:assert/strict');
const mail = require('../services/mailer');

test('Resend sender failures are actionable without disclosing email or reset token', async t => {
    process.env.RESEND_API_KEY = 're_test';
    const logs = [];
    t.mock.method(console, 'error', (...args) => logs.push(args.join(' ')));
    t.mock.method(globalThis, 'fetch', async () => Response.json({
        name: 'validation_error', message: 'The example.com domain is not verified. private@example.com secret-token'
    }, { status: 403 }));
    await assert.rejects(mail({ email: 'private@example.com', resetLink: 'https://example.com/#secret-token' }));
    assert.match(logs.join(' '), /RESEND_FROM_EMAIL domain/);
    assert.doesNotMatch(logs.join(' '), /example.com|secret-token/);
});
