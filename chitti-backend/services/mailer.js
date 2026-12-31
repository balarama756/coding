const { Resend } = require('resend');
const OTPTemplate = require('../Template/OTP');

module.exports = async ({ name, otp, email, resetLink }) => {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL || 'Chati <onboarding@resend.dev>',
        to: email,
        subject: resetLink ? 'Reset your Chati password' : 'Verify your Chati account',
        ...(resetLink ? {
            text: 'Open this single-use link within 15 minutes to choose a new password:\n\n' +
                resetLink + '\n\nIf you did not request this, ignore this email.',
        } : { html: OTPTemplate({ name, otp }) }),
    });
    if (error) throw Error('Email delivery failed');
};
