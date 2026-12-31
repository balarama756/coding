import { useSelector } from 'react-redux';
import { useEffect, useState } from 'react';
import { decryptText, conversationKeys, isEncryptedPayload } from '../utils/e2ee';
import { messagePreview } from '../utils/messageDisplay';

export default function ConversationPreview({ conversation, userId }) {
    const message = conversation.messages?.at(-1);
    const own = useSelector(state => state.auth.user?.publicKey);
    const device = useSelector(state => state.auth.user?.deviceKey);
    const archived = useSelector(state => state.auth.user?.previousPublicKeys);
    const previous = conversation.participants?.find(p => p._id !== userId)?.previousPublicKeys;
    const publicKey = conversation.isGroup ? null : conversation.participants?.find(p => p._id !== userId)?.publicKey;
    const content = message?.content;
    const [preview, setPreview] = useState(null);
    useEffect(() => {
        let cancelled = false;
        setPreview(null);
        if (isEncryptedPayload(content) && publicKey && userId) {
            (async () => {
                const { read: key } = await conversationKeys(userId, own, publicKey, previous, archived, device);
                const text = await decryptText(content, key);
                if (!cancelled) setPreview({ content, publicKey, userId, text });
            })().catch(() => { /* Keep the encrypted placeholder if local keys are unavailable. */ });
        }
        return () => { cancelled = true; };
    }, [content, publicKey, userId, own, previous, archived, device]);
    const text = preview?.content === content && preview?.publicKey === publicKey && preview?.userId === userId
        ? preview.text : content;
    return messagePreview(message ? { ...message, content: text } : null, userId);
}
