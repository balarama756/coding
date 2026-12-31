import { unpack, prefix } from '../../utils/filePayload';
import api from '../../utils/axios';
import { useState, useEffect, useRef } from 'react';
import { Gif, Microphone, PaperPlaneTilt, Phone, VideoCamera, MagnifyingGlass, PushPin, X, ArrowLeft, LockSimple } from '@phosphor-icons/react';
import Dropdown from '../../components/Dropdown';
import EmojiPicker from '../../components/EmojiPicker';
import UserInfo from './UserInfo';
import Giphy from '../../components/Giphy';
import { useDispatch, useSelector } from 'react-redux';
import { ToggleAudioModal } from '../../redux/slices/app';
import Attachment from '../../components/Attachment';
import TypinhIndicator from '../../components/TypinhIndicator';
import { TextMessage, VoiceMessage } from '../../components/Messages';
import VideoRoom from '../../components/VideoRoom';
import AudioRoom from '../../components/AudioRoom';
import { getSocket } from '../../utils/socket';
import { addMessage, setMessages, setTyping, updateMessageSeen, updateMessageReaction, deleteMessage, setPinnedMessages } from '../../redux/slices/message';
import { updateConversationLastMessage, incrementUnread, setActiveConversation } from '../../redux/slices/conversation';
import { toast } from 'react-toastify';
import { displayMessageText, searchLocalMessages } from '../../utils/messageDisplay';
import { conversationKeys, deviceText, decryptText, isEncryptedPayload } from '../../utils/e2ee';
import { playNotificationChime, showBrowserNotification } from '../../utils/notifications';

export default function Inbox() {
    const dispatch = useDispatch();
    const { activeConversation } = useSelector((state) => state.conversation);
    const { messages, typingUsers, pinnedMessages } = useSelector((state) => state.message);
    const { user } = useSelector((state) => state.auth);
    const { blockedUsers } = useSelector((state) => state.conversation);

    const [userInfoOpen, setUserInfoOpen] = useState(false);
    const [videoCall, setVideoCall] = useState(false);
    const [audioCall, setAudioCall] = useState(false);
    const [gifOpen, setGifOpen] = useState(false);
    // Keep drafts only in memory; no plaintext is saved to browser storage.
    const [drafts, setDrafts] = useState({});
    const draftKey = `${user?._id}:${activeConversation?._id}`;
    const inputValue = drafts[draftKey] || '';
    const setInputValue = value => setDrafts(previous => ({
        ...previous,
        [draftKey]: typeof value === 'function' ? value(previous[draftKey] || '') : value,
    }));
    useEffect(() => { setDrafts({}); }, [user?._id]);
    const typingTimeout = useRef(null);
    const typingActive = useRef(false);
    const [replyTo, setReplyTo] = useState(null); // { _id, content, author }
    const [forwardModal, setForwardModal] = useState(null); // messageId
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState(null);
    const [showPinned, setShowPinned] = useState(false);
    const [sharedKey, setSharedKey] = useState(null);
    const keyPromiseRef = useRef(Promise.resolve(null));
    const activeIdRef = useRef(null);
    activeIdRef.current = activeConversation?._id;

    const messagesEndRef = useRef(null);

    const isGroup = activeConversation?.isGroup;
    const otherParticipant = !isGroup
        ? activeConversation?.participants?.find(p => p._id !== user?._id)
        : null;
    const isBlocked = otherParticipant ? blockedUsers.includes(otherParticipant._id) : false;
    const isTyping = typingUsers[activeConversation?._id];

    const formatLastSeen = (dateStr) => {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        const now = new Date();
        const diff = Math.floor((now - d) / 60000);
        if (diff < 1) return 'just now';
        if (diff < 60) return `${diff}m ago`;
        if (diff < 1440) return `${Math.floor(diff / 60)}h ago`;
        return d.toLocaleDateString();
    };

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    useEffect(() => {
        setReplyTo(null);
        setSearchQuery('');
        setSearchResults(null);
        setForwardModal(null);
        typingActive.current = false;
        return () => clearTimeout(typingTimeout.current);
    }, [activeConversation?._id]);

    // Await this conversation's key before handling history or sending text.
    useEffect(() => {
        let cancelled = false;
        setSharedKey(null);
        const keyPromise = (async () => {
            if (isGroup || !user?._id || !otherParticipant?.publicKey) return null;
            try {
                return await conversationKeys(user._id, user.publicKey, otherParticipant.publicKey, otherParticipant.previousPublicKeys, user.previousPublicKeys, user.deviceKey);
            } catch (error) {
                console.error('Unable to initialize message encryption:', error);
                return null;
            }
        })();
        keyPromiseRef.current = keyPromise;
        keyPromise.then(key => { if (!cancelled) setSharedKey(key?.send); });
        return () => { cancelled = true; };
    }, [activeConversation?._id, isGroup, user?._id, user?.deviceKey, user?.publicKey, user?.previousPublicKeys, otherParticipant?.publicKey, otherParticipant?.previousPublicKeys]);

    const decryptMessageObj = async (msg, key) => {
        if (!msg) return msg;
        const decryptedContent = await decryptText(msg.content, key?.read);
        const decryptedReply = msg.replyTo && typeof msg.replyTo === 'object'
            ? { ...msg.replyTo, content: await decryptText(msg.replyTo.content, key?.read) }
            : msg.replyTo;
        const file = msg.type !== 'Text' && decryptedContent?.startsWith(prefix) ? unpack(decryptedContent) : null;
        const visible = file ? file.caption : decryptedContent?.startsWith(prefix) ? 'Attachment unavailable' : decryptedContent;
        if (decryptedReply?.content?.startsWith(prefix)) decryptedReply.content = displayMessageText(decryptedReply.content);
        return { ...msg, file, _encrypted: isEncryptedPayload(msg.content), content: visible, replyTo: decryptedReply };
    };

    // Mark messages as seen when conversation opens
    useEffect(() => {
        if (!activeConversation || !user) return;
        const socket = getSocket();
        if (socket) {
            socket.emit('mark-seen', { conversationId: activeConversation._id, userId: user._id });
        }
    }, [activeConversation?._id, messages.length]);

    useEffect(() => {
        const socket = getSocket();
        if (!socket) return;

        const onSocketError = data => toast.error(data?.message || 'Unable to complete the chat action');
        socket.on('error', onSocketError);

        socket.on('chat-history', async (data) => {
            if (data.conversationId === activeConversation?._id) {
                const history = data.history || [];
                const key = await keyPromiseRef.current;
                const decrypted = await Promise.all(history.map(m => decryptMessageObj(m, key)));
                if (activeIdRef.current !== data.conversationId) return;
                dispatch(setMessages(decrypted));
                // Set pinned messages from conversation
                if (activeConversation?.pinnedMessages) {
                    dispatch(setPinnedMessages(activeConversation.pinnedMessages));
                }
            }
        });

        socket.on('new-direct-message', async (data) => {
            const msgAuthorId = data.message?.author?._id || data.message?.author;
            const isFromOther = msgAuthorId && msgAuthorId !== user?._id;
            const decryptedMsg = data.conversationId === activeConversation?._id
                ? await decryptMessageObj(data.message, await keyPromiseRef.current)
                : data.message;

            if (isFromOther) {
                playNotificationChime();
                showBrowserNotification(
                    otherParticipant?.name || 'New Message',
                    (decryptedMsg?.content?.startsWith('E2EE::') || decryptedMsg?.content?.startsWith(prefix)) ? '🔒 New encrypted message' : (decryptedMsg?.content || 'Sent a message')
                );
            }

            if (data.conversationId === activeIdRef.current) {
                dispatch(addMessage(decryptedMsg));
            } else {
                dispatch(incrementUnread({ conversationId: data.conversationId }));
            }
            dispatch(updateConversationLastMessage({ conversationId: data.conversationId, message: decryptedMsg }));
        });

        socket.on('start-typing', (data) => {
            if (data.conversationId === activeConversation?._id)
                dispatch(setTyping({ conversationId: data.conversationId, typing: true }));
        });

        socket.on('stop-typing', (data) => {
            if (data.conversationId === activeConversation?._id)
                dispatch(setTyping({ conversationId: data.conversationId, typing: false }));
        });

        socket.on('messages-seen', (data) => {
            if (data.conversationId === activeConversation?._id)
                dispatch(updateMessageSeen({ seenBy: data.seenBy }));
        });

        socket.on('message-reaction', (data) => {
            if (data.conversationId === activeConversation?._id)
                dispatch(updateMessageReaction({ messageId: data.messageId, reactions: data.reactions }));
        });

        socket.on('message-deleted', (data) => {
            if (data.conversationId === activeConversation?._id)
                dispatch(deleteMessage({ messageId: data.messageId, deleteForEveryone: data.deleteForEveryone, deletedFor: data.deletedFor }));
        });

        socket.on('pin-updated', (data) => {
            if (data.conversationId === activeConversation?._id)
                dispatch(setPinnedMessages(data.pinnedMessages));
        });

        if (activeConversation?._id) {
            socket.emit('direct-chat-history', { conversationId: activeConversation._id });
        }

        return () => {
            socket.off('error', onSocketError);
            socket.off('chat-history');
            socket.off('new-direct-message');
            socket.off('start-typing');
            socket.off('stop-typing');
            socket.off('messages-seen');
            socket.off('message-reaction');
            socket.off('message-deleted');
            socket.off('pin-updated');
        };
    }, [activeConversation?._id, user?.deviceKey, user?.publicKey, otherParticipant?.publicKey]);

    const handleSendMessage = async (e) => {
        e.preventDefault();
        if (!inputValue.trim() || !activeConversation) return;
        const socket = getSocket();
        if (!socket) return;

        const plain = inputValue.trim();
        const conversationId = activeConversation._id;
        const key = await keyPromiseRef.current;
        if (activeIdRef.current !== conversationId) return;
        if (!isGroup && !key?.send) {
            toast.error('Message not sent. Both users need chat keys. Open Profile > Chat recovery to link this browser.');
            return;
        }
        let payloadContent = plain, devices;
        if (!isGroup) {
            try {
                const { data } = await api.get('/devices/keys/' + conversationId);
                devices = data.keys;
                payloadContent = await deviceText(plain, key, devices);
            } catch {
                toast.error('Cannot verify linked devices. Refresh and try again.');
                return;
            }
        }
        if (activeIdRef.current !== conversationId) return;

        socket.timeout(15000).emit('new-message', {
            senderKey: user?.publicKey,
            devices,
            peerKey: otherParticipant?.publicKey,
            conversationId: activeConversation._id,
            message: {
                author: user?._id,
                content: payloadContent,
                type: 'Text',
                replyTo: replyTo?._id || null,
            },
        }, (err, result) => {
            if (result?.error) toast.error(result.error);
            if (result?.stale && activeIdRef.current === conversationId) {
                setInputValue(current => current || plain);
            }
            if (err) toast.info('Delivery unconfirmed. Check the chat before retrying.');
        });

        setInputValue('');
        setReplyTo(null);
        handleStopTyping();
    };

    const handleTyping = (e) => {
        setInputValue(e.target.value);
        const socket = getSocket();
        if (!socket || !activeConversation) return;
        const targets = isGroup
            ? activeConversation.participants.filter(p => p._id !== user?._id)
            : [otherParticipant];

        if (!typingActive.current) {
            typingActive.current = true;
            targets.forEach(p => {
                if (p) socket.emit('start-typing', { conversationId: activeConversation._id, userId: p._id });
            });
        }
        clearTimeout(typingTimeout.current);
        typingTimeout.current = setTimeout(() => handleStopTyping(), 2000);
    };

    const handleStopTyping = () => {
        clearTimeout(typingTimeout.current);
        typingActive.current = false;
        const socket = getSocket();
        if (!socket || !activeConversation) return;
        const targets = isGroup
            ? activeConversation.participants.filter(p => p._id !== user?._id)
            : [otherParticipant];
        targets.forEach(p => {
            if (p) socket.emit('stop-typing', { conversationId: activeConversation._id, userId: p._id });
        });
    };

    const handleReact = (messageId, emoji) => {
        const socket = getSocket();
        if (!socket) return;
        socket.emit('react-message', { messageId, conversationId: activeConversation._id, userId: user._id, emoji });
    };

    const handleDelete = (messageId, isOwn) => {
        const socket = getSocket();
        if (!socket) return;
        const deleteForEveryone = isOwn;
        socket.emit('delete-message', { messageId, conversationId: activeConversation._id, userId: user._id, deleteForEveryone });
    };

    const handleForward = (messageId) => {
        if (messages.find(message => message._id === messageId)?._encrypted) {
            toast.info('Copy this encrypted message and send it in the destination chat.');
            return;
        }
        setForwardModal(messageId);
    };

    const handlePin = (messageId) => {
        const socket = getSocket();
        if (!socket) return;
        const isPinned = pinnedMessages.includes(messageId);
        socket.emit('pin-message', { messageId, conversationId: activeConversation._id, pin: !isPinned });
    };

    const handleSearch = (e) => {
        e.preventDefault();
        setSearchResults(searchLocalMessages(messages, searchQuery, user?._id));
    };

    const formatTime = (dateStr) => {
        if (!dateStr) return '';
        return new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const getDisplayName = () => {
        if (isGroup) return activeConversation.groupName;
        return otherParticipant?.name;
    };

    const getDisplayAvatar = () => {
        if (isGroup) return activeConversation.groupAvatar || `https://ui-avatars.com/api/?name=${activeConversation.groupName}&background=6366f1&color=fff`;
        return otherParticipant?.avatar || `https://ui-avatars.com/api/?name=${otherParticipant?.name}`;
    };

    const getStatusLine = () => {
        if (isGroup) return `${activeConversation.participants.length} members`;
        if (otherParticipant?.status === 'Online') return <span className='text-success'>Online</span>;
        if (otherParticipant?.lastSeen) return `Last seen ${formatLastSeen(otherParticipant.lastSeen)}`;
        return 'Offline';
    };

    if (!activeConversation) {
        return (
            <div className='flex h-full w-full flex-col items-center justify-center border-l border-stroke dark:border-strokedark bg-gray-50 dark:bg-boxdark-2'>
                <p className='text-gray-400 text-lg'>Select a conversation to start chatting</p>
            </div>
        );
    }

    return (
        <>
            <div className='chat-inbox flex h-full flex-col flex-1 min-w-0 border-l border-stroke dark:border-strokedark'>
                {/* Header */}
                <div className='chat-header shrink-0 flex items-center flex-row justify-between border-b border-stroke dark:border-strokedark px-6 py-4.5'>
                    <div className='flex min-w-0 items-center gap-2'>
                        {/* Back button - mobile only */}
                        <button aria-label='Back to chats' className='lg:hidden shrink-0' onClick={() => dispatch(setActiveConversation(null))}>
                            <ArrowLeft size={22} />
                        </button>
                        <div className='flex min-w-0 items-center cursor-pointer' onClick={() => setUserInfoOpen(p => !p)}>
                            <div className='chat-avatar shrink-0 mr-4.5 h-13 w-13 overflow-hidden rounded-full'>
                                <img src={getDisplayAvatar()} alt='avatar' className='h-full w-full object-cover object-center' />
                            </div>
                            <div className='min-w-0'>
                                <div className='flex items-center gap-2'>
                                    <h5 className='truncate font-medium text-black dark:text-white'>{getDisplayName()}</h5>
                                    {sharedKey && (
                                        <span
                                            title='End-to-End Encrypted (ECDH + AES-GCM)'
                                            className='inline-flex items-center gap-1 rounded-full bg-green-100 dark:bg-green-900/30 px-2 py-0.5 text-[11px] font-medium text-green-700 dark:text-green-400'
                                        >
                                            <LockSimple size={12} weight='bold' />
                                            E2EE
                                        </span>
                                    )}
                                </div>
                                <p className='truncate text-sm'>{getStatusLine()}</p>
                            </div>
                        </div>
                    </div>

                    <div className='chat-actions flex shrink-0 items-center gap-4'>
                        <button onClick={() => setShowPinned(p => !p)} title='Pinned messages' className={showPinned ? 'text-primary' : ''}>
                            <PushPin size={20} />
                        </button>
                        <button onClick={() => setSearchOpen(p => !p)} title='Search messages' className={searchOpen ? 'text-primary' : ''}>
                            <MagnifyingGlass size={20} />
                        </button>
                        <button onClick={() => setVideoCall(p => !p)}><VideoCamera size={24} /></button>
                        <button onClick={() => setAudioCall(p => !p)}><Phone size={24} /></button>
                        <Dropdown />
                    </div>
                </div>

                {/* Search bar */}
                {searchOpen && (
                    <form onSubmit={handleSearch} className='flex items-center gap-2 px-6 py-2 border-b border-stroke dark:border-strokedark bg-gray dark:bg-boxdark-2'>
                        <input
                            type='text'
                            placeholder='Search loaded messages on this device...'
                            value={searchQuery}
                            onChange={e => { setSearchQuery(e.target.value); if (!e.target.value) setSearchResults(null); }}
                            className='flex-1 rounded border border-stroke bg-white dark:bg-boxdark py-1.5 px-3 text-sm outline-none focus:border-primary dark:border-strokedark dark:text-white'
                        />
                        <button type='submit' className='text-primary text-sm font-medium'>Search</button>
                        <button type='button' onClick={() => { setSearchOpen(false); setSearchResults(null); setSearchQuery(''); }}><X size={16} /></button>
                    </form>
                )}

                {/* Search results */}
                {searchResults !== null && (
                    <div className='px-6 py-2 border-b border-stroke dark:border-strokedark bg-gray dark:bg-boxdark-2 max-h-40 overflow-auto space-y-1'>
                        <p className='text-xs text-gray-400 mb-1'>{searchResults.length} result(s) in loaded messages</p>
                        {searchResults.map(m => (
                            <div key={m._id} className='text-sm px-3 py-1.5 rounded bg-white dark:bg-boxdark border border-stroke dark:border-strokedark'>
                                <span className='text-xs text-gray-400 mr-2'>{formatTime(m.createdAt)}</span>
                                {m.content}
                            </div>
                        ))}
                    </div>
                )}

                {/* Pinned messages */}
                {showPinned && pinnedMessages.length > 0 && (
                    <div className='px-6 py-2 border-b border-stroke dark:border-strokedark bg-yellow-50 dark:bg-boxdark-2'>
                        <p className='text-xs font-medium text-yellow-600 mb-1'>📌 Pinned Messages</p>
                        {pinnedMessages.map(id => {
                            const msg = messages.find(m => m._id === id);
                            return msg ? (
                                <div key={id} className='text-sm truncate text-gray-700 dark:text-gray-300'>{displayMessageText(msg.content)}</div>
                            ) : null;
                        })}
                    </div>
                )}

                {/* Messages */}
                <div className='min-h-0 flex-1 space-y-3.5 overflow-auto no-scrollbar px-3 sm:px-6 py-4'>
                    {messages.length === 0 ? (
                        <div className='text-center text-gray-400 py-8'>No messages yet. Say hi! 👋</div>
                    ) : (
                        messages.map((msg, index) => {
                            const isOwn = msg.author === user?._id || msg.author?._id === user?._id;
                            const authorName = isOwn ? user?.name : (isGroup
                                ? activeConversation.participants.find(p => p._id === (msg.author?._id || msg.author))?.name
                                : otherParticipant?.name);
                            const isDeleted = msg._deleted || (msg.deletedFor?.includes(user?._id) && !msg._deleted && msg.deletedFor?.length === (activeConversation?.participants?.length));
                            const deletedForMe = msg.deletedFor?.includes(user?._id);

                            if (deletedForMe && !msg._deleted) return null;

                            if (msg.type === 'Audio' && msg.audioUrl && !isDeleted) {
                                return (
                                    <VoiceMessage
                                        key={msg._id || index}
                                        author={authorName}
                                        audioUrl={msg.audioUrl}
                                        incoming={!isOwn}
                                        timestamp={formatTime(msg.createdAt)}
                                        seenBy={msg.seenBy || []}
                                        currentUserId={user?._id}
                                    />
                                );
                            }

                            return (
                                <TextMessage
                                    key={msg._id || index}
                                    messageId={msg._id}
                                    author={authorName}
                                    content={msg.content || (msg.type !== 'Text' && !msg.file ? 'Attachment unavailable. Please ask the sender to resend it.' : '')}
                                    file={msg.file}
                                    type={msg.type}
                                    incoming={!isOwn}
                                    timestamp={formatTime(msg.createdAt)}
                                    seenBy={msg.seenBy || []}
                                    reactions={msg.reactions || []}
                                    replyTo={msg.replyTo}
                                    currentUserId={user?._id}
                                    isDeleted={isDeleted}
                                    onReact={handleReact}
                                    onReply={() => setReplyTo(msg)}
                                    onDelete={handleDelete}
                                    onForward={handleForward}
                                    onPin={handlePin}
                                />
                            );
                        })
                    )}
                    {isTyping && <TypinhIndicator />}
                    <div ref={messagesEndRef} />
                </div>

                {/* Reply preview bar */}
                {replyTo && (
                    <div className='flex items-center justify-between px-6 py-2 bg-gray dark:bg-boxdark-2 border-t border-stroke dark:border-strokedark'>
                        <div className='text-sm overflow-hidden'>
                            <p className='text-primary font-medium text-xs'>
                                ↩ {typeof replyTo.author === 'object' ? replyTo.author?.name : (replyTo.authorName || 'Reply')}
                            </p>
                            <p className='text-gray-600 dark:text-gray-300 truncate text-xs'>{displayMessageText(replyTo.content)}</p>
                        </div>
                        <button onClick={() => setReplyTo(null)} className='ml-2 flex-shrink-0'><X size={16} /></button>
                    </div>
                )}

                {/* Input */}
                {isBlocked ? (
                    <div className='sticky bottom-0 border-t border-stroke bg-gray-50 px-6 py-5 dark:border-strokedark dark:bg-boxdark-2 flex items-center justify-center'>
                        <p className='text-danger text-sm font-medium'>You blocked this contact. Unblock to send a message.</p>
                    </div>
                ) : (
                    <div className='composer relative shrink-0 border-t border-stroke bg-white dark:border-strokedark dark:bg-boxdark'>
                        <form className='composer-grid' onSubmit={handleSendMessage}>
                            <div className='contents'>
                                <input
                                    type='text' aria-label='Message'
                                    placeholder='Message'
                                    value={inputValue}
                                    onChange={handleTyping}
                                    className='min-w-0 w-full text-base rounded-lg border border-stroke bg-gray px-3 text-black placeholder-body outline-none focus:border-primary dark:border-strokedark dark:bg-boxdark-2 dark:text-white'
                                />
                                <div className='composer-tools flex items-center'>
                                    <button type='button' aria-label='Record audio' onClick={() => dispatch(ToggleAudioModal(true))} className='text-[#98A6AD] hover:text-body'>
                                        <Microphone size={20} weight='bold' />
                                    </button>
                                    <Attachment />
                                    <button type='button' aria-label='GIF' onClick={(e) => { e.preventDefault(); setGifOpen(p => !p); }} className='text-[#98A6AD] hover:text-body'>
                                        <Gif size={20} weight='bold' />
                                    </button>
                                    <EmojiPicker onSelect={(emoji) => setInputValue(prev => prev + emoji)} />
                                </div>
                            </div>
                            <button type='submit' aria-label='Send message' className='composer-send flex items-center justify-center rounded-md bg-primary text-white hover:bg-opacity-90'>
                                <PaperPlaneTilt size={20} weight='bold' />
                            </button>
                        </form>
                        {gifOpen && <div className="composer-popup"><Giphy onSelect={() => setGifOpen(false)} /></div>}
                    </div>
                )}
            </div>

            {/* Forward modal */}
            {forwardModal && (
                <ForwardModal
                    messageId={forwardModal}
                    onClose={() => setForwardModal(null)}
                    currentUserId={user?._id}
                />
            )}

            {videoCall && <VideoRoom 
                open={videoCall} 
                handleClose={() => setVideoCall(false)} 
                currentUser={user}
                otherUser={otherParticipant}
                isGroup={isGroup}
                groupName={activeConversation?.groupName}
                groupAvatar={activeConversation?.groupAvatar}
            />}
            {audioCall && <AudioRoom 
                open={audioCall} 
                handleClose={() => setAudioCall(false)} 
                currentUser={user}
                otherUser={otherParticipant}
                isGroup={isGroup}
                groupName={activeConversation?.groupName}
                groupAvatar={activeConversation?.groupAvatar}
            />}
            {userInfoOpen && (
                <div className='absolute right-0 top-0 bottom-0 z-50 w-full sm:w-80 bg-white dark:bg-boxdark xl:static xl:w-[350px] border-l border-stroke dark:border-strokedark shadow-lg xl:shadow-none flex flex-col'>
                    <UserInfo handleToggleUserInfo={() => setUserInfoOpen(false)} participant={otherParticipant} isGroup={isGroup} />
                </div>
            )}
        </>
    );
}

// Inline forward modal
function ForwardModal({ messageId, onClose, currentUserId }) {
    const { conversations } = useSelector(s => s.conversation);
    const { user } = useSelector(s => s.auth);

    const handleForward = (toConversationId) => {
        const socket = getSocket();
        if (!socket) return;
        socket.emit('forward-message', { messageId, toConversationId, authorId: currentUserId });
        onClose();
    };

    return (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40'>
            <div className='bg-white dark:bg-boxdark rounded-xl shadow-xl w-80 max-h-[60vh] flex flex-col'>
                <div className='flex items-center justify-between px-5 py-4 border-b border-stroke dark:border-strokedark'>
                    <h4 className='font-semibold text-black dark:text-white'>Forward to...</h4>
                    <button onClick={onClose}><X size={20} /></button>
                </div>
                <div className='overflow-auto px-5 py-3 space-y-2'>
                    {conversations.map(conv => {
                        const other = conv.isGroup ? null : conv.participants.find(p => p._id !== user?._id);
                        const name = conv.isGroup ? conv.groupName : other?.name;
                        return (
                            <div
                                key={conv._id}
                                onClick={() => handleForward(conv._id)}
                                className='flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-gray-2 dark:hover:bg-boxdark-2'
                            >
                                <img
                                    src={conv.isGroup
                                        ? `https://ui-avatars.com/api/?name=${conv.groupName}&background=6366f1&color=fff`
                                        : (other?.avatar || `https://ui-avatars.com/api/?name=${other?.name}`)}
                                    className='h-9 w-9 rounded-full object-cover'
                                    alt={name}
                                />
                                <p className='text-sm font-medium text-black dark:text-white'>{name}</p>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
