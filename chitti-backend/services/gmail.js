const isEmail = require('validator/lib/isEmail');

function fail(reason) {
    console.error('Gmail delivery failed:', reason);
    throw Error('Email delivery failed');
}

async function post(url, headers, body) {
    try {
        return await fetch(url, { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(15000) });
    } catch {
        fail('Google request timed out or was unreachable');
    }
}

module.exports = async function sendGmail({ email, otp, resetLink }) {
    const sender = process.env.GMAIL_USER?.trim();
    const client_id = process.env.GMAIL_CLIENT_ID?.trim();
    const client_secret = process.env.GMAIL_CLIENT_SECRET?.trim();
    const refresh_token = process.env.GMAIL_REFRESH_TOKEN?.trim();
    if (!client_id || !client_secret || !refresh_token || !sender) fail('incomplete GMAIL configuration');
    for (const address of [sender, email]) {
        if (typeof address !== 'string' || /[\r\n]/.test(address) || !isEmail(address)) fail('invalid mail address');
    }

    const response = await post('https://oauth2.googleapis.com/token',
        { 'Content-Type': 'application/x-www-form-urlencoded' },
        new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' }));
    const token = await response.json().catch(() => null);
    if (!response.ok || !token?.access_token) {
        if (token?.error === 'invalid_grant') fail('refresh token expired or revoked; authorize the sender again');
        if (token?.error === 'invalid_client') fail('check GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET');
        fail('OAuth HTTP ' + response.status);
    }

    const text = resetLink
        ? 'Use this single-use link within 15 minutes to reset your Chati password:\r\n\r\n' + resetLink
        : 'Your Chati verification code is ' + otp + '. It expires in 10 minutes.';
    const body = Buffer.from(text + '\r\n\r\nIf you did not request this, ignore this email.').toString('base64');
    const message = [
        'From: Chati <' + sender + '>', 'To: ' + email,
        'Subject: ' + (resetLink ? 'Reset your Chati password' : 'Verify your Chati account'),
        'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: base64', '', ...body.match(/.{1,76}/g)
    ].join('\r\n');
    const sent = await post('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' },
        JSON.stringify({ raw: Buffer.from(message).toString('base64url') }));
    if (!sent.ok) fail('Gmail API HTTP ' + sent.status + (sent.status === 403 ? ' (check gmail.send permission and quota)' : ''));
};
