const Conversation = require("../Models/Conversation");
const Message = require("../Models/Message");

const newMessageHandler = async (socket, data, io, ack) => {


    const { message, conversationId } = data || {};
    const reject = reason => {
        if (typeof ack === 'function') return ack({error:reason});
        socket.emit('error',{message:reason});
    };
    if (!message) return reject('Missing message');
    const authenticatedUserId = socket.user?.userId;

    const { content, audioUrl, type, replyTo } = message;

    let committedUpload;
    try {
        //  1. Find the conversationId and verify participant membership
        const conversation = await Conversation.findById(conversationId);

        if (!conversation) {
            return reject('Conversation not found!');
        }

        const isParticipant = conversation.participants.some(
            (id) => id.toString() === authenticatedUserId
        );
        if (!isParticipant) {
            return reject('Not authorized for this conversation!');
        }

        if (replyTo && !conversation.messages.some(id => id.toString() === replyTo)) {
            return reject('Reply must belong to this conversation');
        }

        const attachment = ['Media','Document','Giphy'].includes(type) || (type === 'Audio' && message.upload);
        if (attachment && (!content || typeof content !== 'string' || content.length>200000))
            return reject('Missing attachment details. Refresh and try again.');
        if (!conversation.isGroup && (type === 'Text' || attachment)) {
            const participants = await require('../Models/User').find({
                _id: { $in: conversation.participants }
            }).select('publicKey sessionVersion');
            const sender = participants.find(p => p.id === authenticatedUserId);
            const peer = participants.find(p => p.id !== authenticatedUserId);
            const keys = await require('../utilities/devices').chatKeys(participants);
            const stale = keys.length > 2 || data.devices ? JSON.stringify(keys) !== JSON.stringify(data.devices) : false;
            if (stale || !sender?.publicKey || !peer?.publicKey || data.senderKey !== sender.publicKey ||
                data.peerKey !== peer.publicKey || typeof content !== 'string' || !content.startsWith('E2EE::')) {
                if (typeof ack === 'function') return ack({ stale: true, error: 'Chat keys changed. Refresh before sending again.' });
                return reject('Chat keys changed. Refresh before sending again.');
            }
        }

        const upload = attachment && type !== 'Giphy' ? message.upload : undefined;
        if (attachment && type !== 'Giphy' &&
            !await require('../Models/AttachmentChunk').commitUpload(upload,authenticatedUserId,conversationId,type))
            return reject('Upload incomplete or too large. Please try again.');

        committedUpload = upload;

        // 2. Create a new Message using the authenticated socket user as author
        const newMessage = await Message.create({
            author: authenticatedUserId, content, upload, audioUrl: !attachment && type === 'Audio' ? audioUrl : undefined, type, replyTo: replyTo || null
        });

        // 3. Push the messageId to mesaages array in conversation
        conversation.messages.push(newMessage._id);
        await conversation.save();
        committedUpload = undefined;

        // 4. Populate replyTo on the new message before emitting
        const populatedMessage = await Message.findById(newMessage._id).populate({ path: 'replyTo', select: 'content author' });

        if (typeof ack === 'function') ack({ sent: true });
        // Every authenticated device joins its account room.
        io.to(conversation.participants.map(id => 'account:' + id)).emit('new-direct-message', {
            conversationId, message: populatedMessage,
        });
    }
    catch (error) {
        if (committedUpload) {
            await require('../Models/AttachmentChunk').Chunk.deleteMany({
                upload: committedUpload, owner: authenticatedUserId, chat: conversationId
            }).catch(() => console.error('Attachment cleanup failed'));
        }
        console.error('Unable to save chat message');
        reject('Failed to send message');

    }
};

module.exports = newMessageHandler;