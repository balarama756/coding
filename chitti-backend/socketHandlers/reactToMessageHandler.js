const { canAccessConversation } = require('../utilities/conversationAccess');
const Message = require('../Models/Message');
const Conversation = require('../Models/Conversation');

const reactToMessageHandler = async (socket, data, io) => {
    const { messageId, conversationId, emoji } = data;
    const userId = socket.user?.userId;
    try {
        const conversation = await Conversation.findById(conversationId).populate('participants');
        if (!canAccessConversation(conversation, userId, messageId)) {
            return socket.emit('error', { message: 'Not authorized for this conversation or message' });
        }
        // Remove existing reaction from this user, then add new one
        const message = await Message.findByIdAndUpdate(
            messageId,
            {
                $pull: { reactions: { userId } },
            },
            { new: true }
        );

        if (!message) return socket.emit('error', { message: 'Message not found' });

        // If emoji is provided, add the reaction (empty emoji = remove reaction)
        let updatedMessage = message;
        if (emoji) {
            updatedMessage = await Message.findByIdAndUpdate(
                messageId,
                { $push: { reactions: { userId, emoji } } },
                { new: true }
            );
        }


        conversation.participants.forEach(p => {
            if (p.socketId) {
                io.to(p.socketId).emit('message-reaction', {
                    conversationId,
                    messageId,
                    reactions: updatedMessage.reactions,
                });
            }
        });
    } catch (error) {
        console.log('Error in reactToMessageHandler:', error);
    }
};

module.exports = reactToMessageHandler;
