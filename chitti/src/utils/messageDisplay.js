import { prefix, unpack } from './filePayload.js';
import { isEncryptedPayload } from './e2ee.js';

export function displayMessageText(content) {
    if (content?.startsWith(prefix)) return unpack(content)?.caption || 'Attachment';
    return isEncryptedPayload(content) ? 'Encrypted message' : (content || '');
}

export function messagePreview(message, userId) {
    if (!message) return 'Start a conversation';
    if (message._deleted || message.deletedFor?.includes(userId)) return 'Message deleted';
    const labels = { Media: 'Photo', Audio: 'Voice message', Document: 'Document', Giphy: 'GIF' };
    return labels[message.type] || displayMessageText(message.content) || 'Message';
}

export function searchLocalMessages(messages, query, userId) {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return [];
    return messages.filter(message => !message._deleted &&
        !message.deletedFor?.includes(userId) &&
        !isEncryptedPayload(message.content) &&
        typeof message.content === 'string' &&
        message.content.toLocaleLowerCase().includes(term));
}
