const Message = require('../Models/Message');
const Conversation = require('../Models/Conversation');

const forwardMessageHandler = async (socket, data, io) => {
    const { messageId, toConversationId } = data;
    const authorId = socket.user?.userId;
    try {
        const original = await Message.findById(messageId);
        if (!original) return socket.emit('error', { message: 'Message not found' });

        const source = await Conversation.findOne({ messages: messageId, participants: authorId }).select('_id');
        const conversation = await Conversation.findOne({ _id: toConversationId, participants: authorId });
        if (!source || !conversation || original.deletedFor?.some(id => id.toString() === authorId)) {
            return socket.emit('error', { message: 'Not authorized to forward this message' });
        }
        if (original.upload) return socket.emit('error', { message: 'Download and attach this file in the new chat.' });
        if (original.content?.startsWith('E2EE::')) {
            return socket.emit('error', { message: 'Encrypted messages cannot be forwarded by the server. Copy and send the text instead.' });
        }

        const forwarded = await Message.create({
            author: authorId,
            content: original.content,
            media: original.media,
            audioUrl: original.audioUrl,
            giphyUrl: original.giphyUrl,
            document: original.document,
            type: original.type,
        });


        conversation.messages.push(forwarded._id);
        await conversation.save();

        const updated = await Conversation.findById(toConversationId).populate('participants');
        updated.participants.forEach(p => {
            if (p.socketId) {
                io.to(p.socketId).emit('new-direct-message', {
                    conversationId: toConversationId,
                    message: forwarded,
                });
            }
        });
    } catch (error) {
        console.log('Error in forwardMessageHandler:', error);
    }
};

module.exports = forwardMessageHandler;
