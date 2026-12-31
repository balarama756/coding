// GET ME
const Conversation = require("../Models/Conversation");
const User = require("../Models/User");
const catchAsync = require("../utilities/catchAsync");

exports.getMe = catchAsync(async (req, res, next) => {
    const user = await User.findById(req.user._id).select('-password -otp -otp_expiry_time').lean();
    user.deviceKey = req.device.publicKey;

    res.status(200).json({
        status: 'success',
        message: 'User Info found successfully!',
        data: {
            user,
        },
    });
});
// UPDATE ME
exports.updateMe = catchAsync(async (req, res, next) => {
    const { name, jobTitle, bio, country } = req.body;
    const { _id } = req.user;


    const updatedUser = await User.findByIdAndUpdate(_id, {
        name,
        jobTitle,
        bio,
        country,
    }, {
        new: true,
        validateModifiedOnly: true,
    }
    );
    res.status(200).json({
        status: 'success',
        message: 'Profile Info updated successfully!',
        data: {
            user: updatedUser
        }
    })
});

// UPDATE AVATAR

exports.updateAvatar = catchAsync(async (req, res, next) => {
    const { avatar } = req.body;
    const { _id } = req.user;


    const updatedUser = await User.findByIdAndUpdate(_id, {
        avatar,
    }, {
        new: true,
        validateModifiedOnly: true,
    }
    );
    res.status(200).json({
        status: 'success',
        message: 'Avatar updated successfully!',
        data: {
            user: updatedUser
        }
    })
});

// UPDATE PASSWORD
exports.updatePassword = catchAsync(async (req, res, next) => {
    const { currentPassword, newPassword } = req.body;
    if (typeof currentPassword !== 'string' || !require('../utilities/authConfig').validPassword(newPassword)) {
        return res.status(400).json({ status: 'error', message: 'Use at least 15 characters and at most 72 UTF-8 bytes.' });
    }

    const { _id } = req.user;

    const user = await User.findById(_id).select('+password +passwordIntegrity');

    if (!user.verifyPasswordIntegrity() || !(await user.correctPassword(currentPassword, user.password))) {
        return res.status(400).json({
            status: 'error',
            message: 'Current Password is incorrect',
        })

    }

    user.password = newPassword;
    user.passwordChangedAt = Date.now();
    user.sessionVersion += 1;
    user.set('resetDigest', undefined);
    user.set('resetExpires', undefined);
    user.markModified('resetDigest');
    user.markModified('resetExpires');

    await user.save({});
    const room = 'account:' + user.id;
    req.app.get('io')?.to(room).emit('session-revoked');
    req.app.get('io')?.in(room).disconnectSockets(true);

    res.status(200).json({
        status: 'success',
        message: 'Password updated successfully!',

    })
})

// GET USERS

exports.getUsers = catchAsync(async (req, res, next) => {
    const { _id } = req.user;

    const other_verified_users = await User.find({ _id: { $ne: _id }, verified: true }).select('name avatar _id status');

    res.status(200).json({
        status: 'success',
        message: 'User found successfully!',
        data: {
            users: other_verified_users,
        },
    });
});

// START CONVERSATIONS
exports.startConversation = catchAsync(async (req, res, next) => {
    const { userId } = req.body;
    const { _id } = req.user;

    // Check if a conversation between those two users alreay exists
    let conversation = await Conversation.findOne({
        participants: { $all: [userId, _id], $size: 2 },
        isGroup: { $ne: true },
    }).populate('messages').populate('participants');

    if (conversation) {
        return res.status(200).json({
            status: 'success',
            data: {
                conversation,
            }
        })
    }
    else {
        // Create a new conversation
        let newConversation = await Conversation.create({
            participants: [userId, _id]
        });

        newConversation = await Conversation.findById(newConversation._id).populate('messages').populate('participants'); // Corrected from conversation to Conversation


        return res.status(201).json({
            status: 'success',
            data: {
                conversation: newConversation,
            },
        });


    }
});

// GET CONVERSATIONS
exports.getConversations = catchAsync(async (req, res, next) => {
    const { _id } = req.user;

    const conversations = await Conversation.find({
        participants: { $in: [_id] },
    }).populate('messages').populate('participants');

    const validConversations = conversations.filter(
        (c) => c.participants.every((p) => p !== null)
    );

    res.status(200).json({
        status: 'success',
        data: { conversation: validConversations },
    })
});

// CREATE GROUP
exports.createGroup = catchAsync(async (req, res, next) => {
    const { groupName, participants } = req.body;
    const { _id } = req.user;

    const allParticipants = [...new Set([...participants, _id.toString()])];

    let newConversation = await Conversation.create({
        participants: allParticipants,
        isGroup: true,
        groupName,
        groupAdmin: _id,
    });

    newConversation = await Conversation.findById(newConversation._id).populate('messages').populate('participants');

    res.status(201).json({
        status: 'success',
        data: { conversation: newConversation },
    });
});

// BLOCK USER
exports.blockUser = catchAsync(async (req, res, next) => {
    const { userId } = req.body;
    const { _id } = req.user;

    await User.findByIdAndUpdate(_id, { $addToSet: { blockedUsers: userId } });

    res.status(200).json({ status: 'success', message: 'User blocked' });
});

// UNBLOCK USER
exports.unblockUser = catchAsync(async (req, res, next) => {
    const { userId } = req.body;
    const { _id } = req.user;

    await User.findByIdAndUpdate(_id, { $pull: { blockedUsers: userId } });

    res.status(200).json({ status: 'success', message: 'User unblocked' });
});

// SEARCH MESSAGES
exports.searchMessages = catchAsync(async (req, res, next) => {
    const { q, conversationId } = req.query;
    if (!q) return res.status(400).json({ status: 'error', message: 'Query required' });

    const conversation = await Conversation.findOne({ _id: conversationId, participants: req.user._id }).select('messages');
    if (!conversation) return res.status(404).json({ status: 'error', message: 'Conversation not found' });

    const Message = require('../Models/Message');
    const results = await Message.find({
        _id: { $in: conversation.messages },
        content: { $regex: q, $options: 'i' },
    });

    res.status(200).json({ status: 'success', data: { messages: results } });
});

// GET UNREAD COUNT
exports.getUnreadCount = catchAsync(async (req, res, next) => {
    const { _id } = req.user;
    const Message = require('../Models/Message');

    const conversations = await Conversation.find({ participants: { $in: [_id] } }).select('messages lastReadAt');

    const unreadCounts = {};
    for (const conv of conversations) {
        const lastRead = conv.lastReadAt?.get(_id.toString());
        const query = { _id: { $in: conv.messages }, author: { $ne: _id }, seenBy: { $ne: _id } };
        if (lastRead) query.createdAt = { $gt: lastRead };
        const count = await Message.countDocuments(query);
        if (count > 0) unreadCounts[conv._id] = count;
    }

    res.status(200).json({ status: 'success', data: { unreadCounts } });
});

function validPublicKey(value) {
    if (typeof value !== 'string' || value.length > 512) return false;
    try {
        const jwk = JSON.parse(value);
        if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' ||
            Object.keys(jwk).some(k => !['kty', 'crv', 'x', 'y', 'ext', 'key_ops'].includes(k))) return false;
        require('node:crypto').createPublicKey({ key: jwk, format: 'jwk' });
        return true;
    } catch { return false; }
}

// First registration only. Older clients must never replace an existing identity.
exports.updatePublicKey = catchAsync(async (req, res) => {
    const { publicKey } = req.body;
    if (!validPublicKey(publicKey)) return res.status(400).json({ message: 'Invalid public key' });
    const user = await User.findOneAndUpdate(
        { _id: req.user._id, publicKey: null, keyBackup: null },
        { $set: { publicKey } }, { new: true }
    ).select('publicKey');
    if (!user) return res.status(409).json({ message: 'Key already registered. Reload to link this device.' });
    res.json({ status: 'success', data: { publicKey } });
});

exports.getKeyBackup = catchAsync(async (req, res) => {
    const user = await User.findById(req.user._id).select('publicKey keyBackup');
    res.set('Cache-Control', 'no-store').json({ publicKey: user.publicKey, backup: user.keyBackup || null });
});

const { challengeFor, proofDigest } = require('../utilities/chatRotation');

function validBackup({ publicKey, previous, backup }) {
    return validPublicKey(publicKey) && typeof previous === 'string' && previous !== publicKey &&
        typeof backup === 'string' && /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{100,2048}$/.test(backup);
}

exports.rotationChallenge = catchAsync(async (req, res) => {
    const { previous, publicKey, backup } = req.body;
    if (!validBackup(req.body) || previous !== req.user.publicKey)
        return res.status(409).json({ message: 'Reload Chat recovery to check the current key.' });
    const { digest, challenge } = await challengeFor(req.user.id, previous, publicKey, backup);
    const result = await User.updateOne({
        _id: req.user._id, publicKey: previous, keyBackup: { $ne: null },
    }, { $set: { rotationDigest: digest, rotationExpires: new Date(Date.now() + 120000) } });
    if (!result.modifiedCount) return res.status(409).json({ message: 'Reload Chat recovery before continuing.' });
    res.set('Cache-Control', 'no-store').json(challenge);
});

const writeBackup = mode => catchAsync(async (req, res) => {
    const { password, publicKey, previous, backup, proof, confirmReset } = req.body;
    const isReplace = mode === 'replace';
    const isReset = mode === 'reset';
    if (!validBackup(req.body) || typeof password !== 'string' ||
        (isReplace && (typeof proof !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(proof))) ||
        (isReset && confirmReset !== true))
        return res.status(400).json({ message: 'Invalid backup request' });
    const user = await User.findById(req.user._id).select('+password +passwordIntegrity');
    if (!user.verifyPasswordIntegrity() || !(await user.correctPassword(password, user.password)))
        return res.status(403).json({ message: 'Check your current account password.' });
    const condition = isReplace ? {
        keyBackup: { $ne: null }, rotationExpires: { $gt: new Date() },
        rotationDigest: proofDigest(user.id, previous, publicKey, backup, proof),
    } : isReset ? {
        keyBackup: { $ne: null },
    } : { keyBackup: null };
    const result = await User.updateOne(
        { _id: user._id, publicKey: previous, password: user.password, ...condition },
        {
            $set: { publicKey, keyBackup: backup }, $addToSet: { previousPublicKeys: previous },
            $unset: { rotationDigest: 1, rotationExpires: 1 }
        }
    );
    if (!result.modifiedCount) return res.status(409).json({ message: 'Key changed or verification expired. Reload before continuing.' });
    res.json({ status: 'success' });
    try {
        const contacts = await Conversation.distinct('participants', { participants: user._id });
        req.app.get('io')?.to([...contacts, user.id].map(id => 'account:' + id)).emit('chat-key-changed', user.id);
    } catch { console.warn('Chat key notification unavailable'); }
});

exports.createKeyBackup = writeBackup('create');
exports.replaceKeyBackup = writeBackup('replace');
exports.resetKeyBackup = writeBackup('reset');
