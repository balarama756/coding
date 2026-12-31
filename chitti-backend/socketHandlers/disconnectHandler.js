const User = require("../Models/User");

const disconnectHandler = async (socket) => {
    // Log the disconnection
    console.log(`User disconnected: ${socket.id}`);

    const remaining = socket.nsp.adapter.rooms.get('account:' + socket.user.userId);
    if (remaining?.size) {
        await User.updateOne({ socketId: socket.id }, { $set: { socketId: remaining.values().next().value } });
        return;
    }
    // Update user document: Set socketId to undefined and status to offline
    const user = await User.findOneAndUpdate(
        { socketId: socket.id },
        { socketId: undefined, status: 'Offline', lastSeen: new Date() },
        { new: true, validateModifiedOnly: true }
    );

    if (user) {
        // Broadcast to everyone except the disconnect user that the user has gone offline
        socket.broadcast.emit('user-disconnected', {
            message: `User ${user.name} has gone offline`,
            userId: user._id,
            status: 'Offline',
        });
    } else {
        console.log(`User with Socket ID ${socket.id} not found`);
    }
};

module.exports = disconnectHandler;