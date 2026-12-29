const idOf = value => String(value?._id || value || '');

const canAccessConversation = (conversation, userId, messageId) => Boolean(
    userId && conversation &&
    conversation.participants.some(participant => idOf(participant) === idOf(userId)) &&
    (!messageId || conversation.messages.some(message => idOf(message) === idOf(messageId)))
);

module.exports = { canAccessConversation };
