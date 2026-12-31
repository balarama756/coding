const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { randomBytes, createHash } = require('node:crypto');
const Device = mongoose.model('Device', new mongoose.Schema({
    _id: String, owner: { type: mongoose.Schema.Types.ObjectId, index: true },
    version: Number, label: String, publicKey: String,
    expires: { type: Date, expires: 0 },
}, { timestamps: true }));

function label(agent = '') {
    const os = ['iPhone','iPad','Android','Windows','Macintosh','Linux'].find(x => agent.includes(x)) || 'Device';
    const browser = /Edg/.test(agent) ? 'Edge' : /Chrome|CriOS/.test(agent) ? 'Chrome' :
        /Firefox|FxiOS/.test(agent) ? 'Firefox' : /Safari/.test(agent) ? 'Safari' : 'Browser';
    return os + ' / ' + browser;
}

const random = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const active = user => ({ owner: user._id, version: user.sessionVersion, expires: { $gt: new Date() } });
async function issue(user, deviceLabel, publicKey) {
    const sid = random();
    const token = jwt.sign({ userId: user._id, version: user.sessionVersion, sid }, process.env.TOKEN_KEY,
        { expiresIn: process.env.JWT_EXPIRES_IN || '7d', algorithm: 'HS256' });
    await Device.create({ _id: sid, owner: user._id, version: user.sessionVersion,
        label: deviceLabel, publicKey, expires: new Date(jwt.decode(token).exp * 1000) });
    return token;
}

async function lookup(user, claims) {
    if (!claims.sid || claims.version !== user.sessionVersion) return null;
    return Device.findOne({ ...active(user), _id: claims.sid });
}

module.exports = { Device, issue, lookup, label, random, digest, active };
module.exports.chatKeys = async users => {
    const devices = await Device.find({ $or: users.map(active), publicKey: { $ne: null } });
    return [...new Set([...users.map(user => user.publicKey), ...devices.map(device => device.publicKey)].filter(Boolean))].sort();
};
