const Conversation = require("../Models/Conversation");
const Message = require("../Models/Message");

const newMessageHandler = async (socket, data, io, ack) => {


    const { message, conversationId } = data;
    const authenticatedUserId = socket.user?.userId;

    const { content, media, audioUrl, document, type, giphyUrl, replyTo } = message;

    try {
        //  1. Find the conversationId and verify participant membership
        const conversation = await Conversation.findById(conversationId);

        if (!conversation) {
            return socket.emit('error', { message: 'Conversation not found!' });
        }

        const isParticipant = conversation.participants.some(
            (id) => id.toString() === authenticatedUserId
        );
        if (!isParticipant) {
            return socket.emit('error', { message: 'Not authorized for this conversation!' });
        }

        if (replyTo && !conversation.messages.some(id => id.toString() === replyTo)) {
            return socket.emit('error', { message: 'Reply must belong to this conversation' });
        }

        if (!conversation.isGroup && type === 'Text') {
            const participants = await require('../Models/User').find({
                _id: { $in: conversation.participants }
            }).select('publicKey sessionVersion');
            const sender = participants.find(p => p.id === authenticatedUserId);
            const peer = participants.find(p => p.id !== authenticatedUserId);
            const keys = await require('../utilities/devices').chatKeys(participants);
            const stale = keys.length > 2 || data.devices ? JSON.stringify(keys) !== JSON.stringify(data.devices) : false;
            if (stale || !sender?.publicKey || !peer?.publicKey || data.senderKey !== sender.publicKey ||
                data.peerKey !== peer.publicKey || typeof content !== 'string' || !content.startsWith('E2EE::')) {
                if (typeof ack === 'function') ack({ stale: true });
                return socket.emit('error', { message: 'Chat keys changed. Refresh before sending again.' });
            }
        }

        // 2. Create a new Message using the authenticated socket user as author
        const newMessage = await Message.create({
            author: authenticatedUserId, content, media, audioUrl, document, type, giphyUrl, replyTo: replyTo || null
        });

        // 3. Push the messageId to mesaages array in conversation
        conversation.messages.push(newMessage._id);
        await conversation.save();

        // 4. Populate replyTo on the new message before emitting
        const populatedMessage = await Message.findById(newMessage._id).populate({ path: 'replyTo', select: 'content author' });

        if (typeof ack === 'function') ack({ sent: true });
        // Every authenticated device joins its account room.
        io.to(conversation.participants.map(id => 'account:' + id)).emit('new-direct-message', {
            conversationId, message: populatedMessage,
        });
    }
    catch (error) {
        console.log('Error hanadling new message:', error);
        socket.emit('error', { message: 'Failed to send message' });

    }
};

module.exports = newMessageHandler;