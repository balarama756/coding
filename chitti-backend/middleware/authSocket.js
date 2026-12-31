const jwt = require('jsonwebtoken');
const User = require('../Models/User');

const config = process.env;

const verifyTokenSocket = async (socket, next) => {
    const token = socket.handshake.auth?.token;

    try {
        const decoded = jwt.verify(token, config.TOKEN_KEY, { algorithms: ['HS256'] });
        const user = await User.findById(decoded.userId);
        if (!user?.verified || (decoded.version ?? 0) !== user.sessionVersion || user.changedPasswordAfter(decoded.iat)) throw Error('Invalid session');
        const device = await require('../utilities/devices').lookup(user, decoded);
        if (!device) throw Error('Session ended');
        socket.deviceKey = device.publicKey;
        socket.user = decoded;
    }
    catch (err) {
        const socketError = new Error('NOT_AUTHORIZED');
        return next(socketError);
    }

    next();
};

module.exports = verifyTokenSocket;