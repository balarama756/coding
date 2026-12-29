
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
            type: String,
        },
        passwordIntegrity: {
            type: String,
            select: false,
        },
        passwordChangedAt: {
            type: Date,
        },
        verified: {
            type: Boolean, // true, false
            default: false,
        },
        otp: {
            type: String,
        },
        otp_expiry_time: {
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

            console.log(this.otp.toString(), 'FROM PRE SAVE HOOK');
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
    const secret = process.env.TOKEN_KEY || '';
    return crypto
        .createHmac('sha256', secret)
        .update(`${this._id.toString()}:${this.password}`)
        .digest('hex');
};
userSchema.methods.verifyPasswordIntegrity = function () {
    if (!this.passwordIntegrity) return true; // Legacy account before integrity check
    const expected = this.computePasswordIntegrity();
    if (this.passwordIntegrity.length !== expected.length) return false;
    return crypto.timingSafeEqual(
        Buffer.from(this.passwordIntegrity, 'utf8'),
        Buffer.from(expected, 'utf8')
    );
};

const User = new mongoose.model('User', userSchema);
module.exports = User;