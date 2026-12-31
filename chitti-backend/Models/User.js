
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const mongoose = require('mongoose');
const validator = require('validator');

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, 'Name is requried'],
            trim: true,
        },
        jobTitle: {
            type: String,
        },
        bio: {
            type: String,
            trim: true,
        },
        country: {
            type: String,
        },

        avatar: {
            type: String,
        },
        email: {
            type: String,
            required: [true, 'Email is requried'],
            validate: {
                validator: function (email) {
                    return validator.isEmail(email);
                },
                message: (props) => `Email (${props.value}) is invalid!`,
            },
            unique: true,

        },
        password: {
            select: false,
            type: String,
        },
        passwordIntegrity: {
            type: String,
            select: false,
        },
        sessionVersion: { type: Number, default: 0 },
        resetDigest: { type: String, select: false },
        resetExpires: { type: Date, select: false },
        passwordChangedAt: {
            type: Date,
        },
        verified: {
            type: Boolean, // true, false
            default: false,
        },
        otp: {
            select: false,
            type: String,
        },
        otpAttempts: { type: Number, select: false, default: 0 },
        otp_expiry_time: {
            select: false,
            type: Date,
        },
        status: {
            type: String,
            enum: ['Online', 'Offline'],
            default: 'Offline',
        },
        socketId: { type: String },
        lastSeen: { type: Date },
        blockedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
        publicKey: { type: String },
        previousPublicKeys: { type: [String], default: undefined },
        rotationDigest: { type: String, select: false },
        rotationExpires: { type: Date, select: false },
        keyBackup: { type: String, select: false },
    },
    {
        timestamps: true,
    }
);

// PRE SAVE HOOK

userSchema.pre('save', async function (next) {
    // only run this functon if otp is modified
    if (this.isModified('otp') && this.otp) {
        if (this.otp) {
            // Hash the otp with the cost of 12
            this.otp = await bcrypt.hash(this.otp.toString(), 12);

        }


    }

    if (this.isModified('password') && this.password) {
        if (this.password) {
            this.password = await bcrypt.hash(this.password.toString(), 12);
            this.passwordIntegrity = this.computePasswordIntegrity();
        }
    }


    next();
});


// METHOD
userSchema.methods.correctOTP = async function (candidateOTP, userOTP) {
    return await bcrypt.compare(candidateOTP, userOTP);
};
userSchema.methods.correctPassword = async function (candidatePassword, userPassword) {
    return await bcrypt.compare(candidatePassword, userPassword);
};
userSchema.methods.changedPasswordAfter = function (JWTTimestamp) {
    if (this.passwordChangedAt) {
        const changedTimestamp = parseInt(this.passwordChangedAt.getTime() / 1000, 10);
        return JWTTimestamp < changedTimestamp;
    }
    return false;
}

userSchema.methods.computePasswordIntegrity = function () {
    const secret = process.env.PASSWORD_INTEGRITY_KEY;
    return crypto
        .createHmac('sha256', secret)
        .update(`${this._id.toString()}:${this.password}`)
        .digest('hex');
};
userSchema.methods.verifyPasswordIntegrity = function () {
    if (!/^[a-f0-9]{64}$/.test(this.passwordIntegrity || '')) return false;
    return crypto.timingSafeEqual(
        Buffer.from(this.passwordIntegrity, 'hex'),
        Buffer.from(this.computePasswordIntegrity(), 'hex')
    );
};

const User = new mongoose.model('User', userSchema);
module.exports = User;