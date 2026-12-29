const Conversation = require('../Models/Conversation');

const pinMessageHandler = async (socket, data, io) => {
    const { messageId, conversationId, pin } = data;
    try {
        const update = pin
            ? { $addToSet: { pinnedMessages: messageId } }
            : { $pull: { pinnedMessages: messageId } };

        const conversation = await Conversation.findOneAndUpdate({ _id: conversationId, participants: socket.user?.userId, messages: messageId }, update, { new: true }).populate('participants');

        if (!conversation) return socket.emit('error', { message: 'Not authorized for this conversation or message' });
        conversation.participants.forEach(p => {
            if (p.socketId) {
                io.to(p.socketId).emit('pin-updated', {
                    conversationId,
                    pinnedMessages: conversation.pinnedMessages,
                });
            }
        });
    } catch (error) {
        console.log('Error in pinMessageHandler:', error);
    }
};

module.exports = pinMessageHandler;
