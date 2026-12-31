const { randomBytes, createHash } = require('node:crypto');
const bcrypt = require('bcryptjs');
const User = require('../Models/User');
const mail = require('../services/mailer');
const { validPassword } = require('../utilities/authConfig');
const catchAsync = require('../utilities/catchAsync');

const digest = token => createHash('sha256').update(token).digest('hex');
const invalid = { status: 'error', message: 'This link is invalid or expired. Request a new link.' };

async function sendLink(email) {
    let base;
    try {
        base = new URL(process.env.CLIENT_URL);
        if (base.protocol !== 'https:' && !(base.protocol === 'http:' && base.hostname === 'localhost' &&
            process.env.NODE_ENV !== 'production' && !process.env.RENDER)) throw Error();
    } catch {
        console.error('Password reset failed: check CLIENT_URL (HTTPS frontend origin required)');
        return;
    }
    const token = randomBytes(32).toString('hex');
    const now = Date.now();
    const user = await User.findOneAndUpdate({
        email, verified: true,
        $or: [{ resetExpires: { $exists: false } }, { resetExpires: { $lte: new Date(now + 14 * 60000) } }],
    }, { $set: { resetDigest: digest(token), resetExpires: new Date(now + 15 * 60000) } });
    if (user) {
        try {
            await mail({ email: user.email, resetLink: base.origin + '/auth/reset-password#' + token });
        } catch {
            // Remove only this failed attempt so a retry can proceed immediately.
            await User.updateOne({ _id: user._id, resetDigest: digest(token) },
                { $unset: { resetDigest: 1, resetExpires: 1 } });
        }
    }
}

exports.requestReset = (req, res) => {
    res.json({ message: 'If a verified account exists, a reset link will arrive shortly. Check your spam folder too.' });
    sendLink(req.body.email).catch(() => console.error('Password reset failed during token generation or database update.'));
};

exports.resetPassword = catchAsync(async (req, res) => {
    const { token, password } = req.body || {};
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return res.status(400).json(invalid);
    if (!validPassword(password)) return res.status(400).json({ message: 'Use at least 15 characters and at most 72 UTF-8 bytes.' });
    const filter = { verified: true, resetDigest: digest(token), resetExpires: { $gt: new Date() } };
    const user = await User.findOne(filter).select('_id');
    if (!user) return res.status(400).json(invalid);
    // Atomic update bypasses save hooks, so compute both values before consuming the link.
    user.password = await bcrypt.hash(password, 12);
    const result = await User.updateOne({
        ...filter, _id: user._id, resetExpires: { $gt: new Date() },
    }, {
        $set: { password: user.password, passwordIntegrity: user.computePasswordIntegrity(), passwordChangedAt: new Date() },
        $inc: { sessionVersion: 1 },
        $unset: { resetDigest: 1, resetExpires: 1 },
    });
    if (!result.modifiedCount) return res.status(400).json(invalid);
    req.app.get('io')?.to('account:' + user.id).emit('session-revoked');
    req.app.get('io')?.in('account:' + user.id).disconnectSockets(true);
    res.json({ message: 'Password updated. Sign in with your new password.' });
});
