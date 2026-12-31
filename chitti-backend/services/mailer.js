const { Resend } = require('resend');
const OTPTemplate = require('../Template/OTP');

function deliveryError(reason) {
    console.error('Resend email failed:', reason);
    return Error('Email delivery failed');
}

function classify(error) {
    // Never log raw provider responses. They can contain addresses or message content.
    const message = String(error.message || '');
    if (/testing emails|only send.*own email/i.test(message)) return 'test sender restricted to account owner';
    if (/domain.*verif|verify.*domain/i.test(message)) return 'verify RESEND_FROM_EMAIL domain in Resend';
    if (/api key/i.test(message)) return 'check RESEND_API_KEY and sending permissions';
    if (/from.*address|from.*field/i.test(message)) return 'invalid RESEND_FROM_EMAIL';
    const code = ['validation_error', 'invalid_api_key', 'restricted_api_key', 'rate_limit_exceeded',
        'daily_quota_exceeded', 'monthly_quota_exceeded', 'application_error', 'internal_server_error']
        .includes(error.name) ? error.name : 'request failed';
    return Number.isInteger(error.statusCode) ? code + ' HTTP ' + error.statusCode : code;
}

module.exports = async ({ name, otp, email, resetLink }) => {
    if (process.env.MAIL_PROVIDER === 'gmail') {
        return require('./gmail')({ email, otp, resetLink });
    }
    const key = process.env.RESEND_API_KEY?.trim();
    if (!key) throw deliveryError('missing RESEND_API_KEY');
    const resend = new Resend(key);
    const { error } = await resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL?.trim() || 'Chati <onboarding@resend.dev>',
        to: email,
        subject: resetLink ? 'Reset your Chati password' : 'Verify your Chati account',
        ...(resetLink ? {
            text: 'Open this single-use link within 15 minutes to choose a new password:\n\n' +
                resetLink + '\n\nIf you did not request this, ignore this email.',
        } : { html: OTPTemplate({ name, otp }) }),
    }).catch(() => { throw deliveryError('transport or SDK failure'); });
    if (error) throw deliveryError(classify(error));
};
