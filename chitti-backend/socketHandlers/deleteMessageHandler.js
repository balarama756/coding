const { canAccessConversation } = require('../utilities/conversationAccess');
const Message = require('../Models/Message');
const Conversation = require('../Models/Conversation');

const deleteMessageHandler = async (socket, data, io) => {
    const { messageId, conversationId, deleteForEveryone } = data;
    const userId = socket.user?.userId;
    try {
        const conversation = await Conversation.findById(conversationId).populate('participants');
        if (!canAccessConversation(conversation, userId, messageId)) {
            return socket.emit('error', { message: 'Not authorized for this conversation or message' });
        }
        let updatedMessage;
        if (deleteForEveryone) {
            // Clear content and mark deleted for all
            updatedMessage = await Message.findOneAndUpdate(
                { _id: messageId, author: userId },
                { content: '', media: [], audioUrl: null, giphyUrl: null, document: null, deletedFor: [] },
                { new: true }
            );
        } else {
            updatedMessage = await Message.findByIdAndUpdate(
                messageId,
                { $addToSet: { deletedFor: userId } },
                { new: true }
            );
        }


        if (!updatedMessage) return socket.emit('error', { message: 'Only the author can delete for everyone' });
        if (deleteForEveryone && updatedMessage.upload) {
            await require('../Models/AttachmentChunk').Chunk.deleteMany({upload:updatedMessage.upload,chat:conversationId});
        }
        conversation.participants.forEach(p => {
            if (!deleteForEveryone && p._id.toString() !== userId) return;
            if (p.socketId) {
                io.to(p.socketId).emit('message-deleted', {
                    conversationId,
                    messageId,
                    deleteForEveryone,
                    deletedFor: updatedMessage.deletedFor,
                });
            }
        });
    } catch (error) {
        console.log('Error in deleteMessageHandler:', error);
    }
};

module.exports = deleteMessageHandler;
