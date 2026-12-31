const catchAsync = require("../utilities/catchAsync");
const { randomInt } = require('node:crypto');
const User = require("../Models/User");
const jwt = require('jsonwebtoken');
const { promisify } = require('util');
const Mailer = require("../services/mailer");




const { issue, lookup, label } = require('../utilities/devices');

// Register New User
exports.register = catchAsync(async (req, res, next) => {
    const { name, email, password } = req.body;

    // Find an existing user by email
    const existing_user = await User.findOne({ email });

    // If the user exists, check their verified status
    if (existing_user) {
        if (existing_user.verified === true) {
            // Email already in use
            return res.status(400).json({
                status: 'error',
                message: 'Email already in use'
            });
        } else if (existing_user.verified === false) {
            // If the user exists but is not verified, delete them
            await User.findOneAndDelete({ _id: existing_user._id, verified: false });
        }
    }

    // Create a new user record since either no user existed or the previous one was deleted
    const new_user = await User.create({
        name,
        email,
        password,
    });

    req.userId = new_user.id;

    // Proceed to the next middleware (for OTP or similar)
    next();
});
// send OTP

exports.sendOTP = catchAsync(async (req, res, next) => {
    const { userId } = req;
    //  generate new OTP
    const new_otp = String(randomInt(1000, 10000));



    const otp_expiry_time = Date.now() + 10 * 60 * 1000; // 10 Mins after otp is created

    const user = await User.findByIdAndUpdate(
        userId,
        {

            otp_expiry_time: otp_expiry_time,
        },
        { new: true, validateModifiedOnly: true }
    );

    user.otpAttempts = 0;
    user.otp = new_otp;
    await user.save({})

    await Mailer({name: user.name, email: user.email, otp: new_otp});

    res.status(200).json({
        status: 'success',
        message: 'OTP sent successfully!',
    });
});

//Resend OTP
exports.resendOTP = catchAsync(async (req, res, next) => {
    const { email } = req.body;
    const user = await User.findOne({
        email,
    });

    if (!user || user.verified) {
        return res.status(400).json({
            status: 'error',
            message: 'Email is Invalid',
        });
    }

    //  generate new OTP
    const new_otp = String(randomInt(1000, 10000));
    
   

    const otp_expiry_time = Date.now() + 10 * 60 * 1000; // 10 Mins after otp is created

    user.otp_expiry_time = otp_expiry_time;
    user.otpAttempts = 0;
    user.otp = new_otp;

    await user.save({});

    await Mailer({name: user.name, email: user.email, otp: new_otp});


    res.status(200).json({
        status: 'success',
        message: 'OTP Sent Successfully!',
    });


});


// verify OPT

exports.verifyOTP = catchAsync(async (req, res, next) => {
    // 
    const { email, otp } = req.body;



    const user = await User.findOneAndUpdate({
        email, verified: false,
        otp_expiry_time: { $gt: Date.now() },
        $or: [{ otpAttempts: { $lt: 5 } }, { otpAttempts: { $exists: false } }],
    }, { $inc: { otpAttempts: 1 } }, { new: true }).select('+otp +password +passwordIntegrity');

    

    if (!user) {
        return res.status(400).json({
            status: 'error',
            message: 'Email is Invalid or OTP expired',
        });
    }

    if (user.verified) {
        return res.status(400).json({
            status: 'error',
            message: 'Email is already verified',
        });
    }
    if (!user.otp || !user.verifyPasswordIntegrity() || !(await user.correctOTP(String(otp), user.otp))) {
       return res.status(400).json(
            {
                status: 'error',
                message: 'OTP is incorrect',
            });
    }

    // Consume only the still-current, unexpired code once.
    const confirmed = await User.findOneAndUpdate({
        _id: user._id, verified: false, otp: user.otp,
        otp_expiry_time: { $gt: Date.now() },
    }, { $set: { verified: true }, $unset: { otp: 1, otp_expiry_time: 1 } });
    if (!confirmed) return res.status(400).json({ status: 'error', message: 'Invalid or expired code' });

    const token = await issue(user, label(req.get('user-agent')));

    res.status(200).json({
        status: 'success',
        message: 'Email verified successfully!',
        token,
        user_id: user._id,
        user: {
            _id: user._id,
            name: user.name,
            email: user.email,
            avatar: user.avatar,
            status: user.status,
            jobTitle: user.jobTitle,
            bio: user.bio,
        },
    });


});

// Login
exports.login = catchAsync(async (req, res, next) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({
            status: 'error',
            message: 'Both email and password are requried',
        });
    }

    const user = await User.findOne({
        email: email,
    }).select('+password +passwordIntegrity');

    if (!user || !user.password || !(await user.correctPassword(password, user.password))) {
        return res.status(400).json({
            status: 'error',
            message: 'Email or password is incorrect',
        });
    }

    if (!user.verifyPasswordIntegrity()) {
        return res.status(401).json({
            status: 'error',
            message: 'Unable to sign in. Use Forgot password to recover your account.',
        });
    }


    if (!user.verified) {
        return res.status(400).json({
            status: 'error',
            message: 'Email not verified. Please verify your account first.',
        });
    }

    const token = await issue(user, label(req.get('user-agent')));

    res.status(200).json({
        status: 'success',
        message: 'Logged in successfully!',
        token,
        user_id: user._id,
        user: {
            _id: user._id,
            name: user.name,
            email: user.email,
            avatar: user.avatar,
            status: user.status,
            jobTitle: user.jobTitle,
            bio: user.bio,
        },
    });

});

// Protect 
exports.protect = catchAsync(async (req, res, next) => {
    try {

        // 1) Getting token and check if it's there

        let token;
        if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
            token = req.headers.authorization.split(' ')[1];
        } else if (req.cookies.jwt) {
            token = req.cookies.jwt;

        }

        if (!token) {
            return res.status(401).json({
                message: 'You are not logged in! Please log in to access application',
            });

        }

        // 2) Verification of token
        const decoded = await promisify(jwt.verify)(token, process.env.TOKEN_KEY, { algorithms: ['HS256'] });

        // 3) Check if user still exists
        const this_user = await User.findById(decoded.userId);
        if (!this_user?.verified) {
            return res.status(401).json({
                message: 'The user belonging to this token does no longer exists.'
            });
        }

        // 4) Check if user changed password after the token was issued
        if ((decoded.version ?? 0) !== this_user.sessionVersion || this_user.changedPasswordAfter(decoded.iat)) {
            return res.status(401).json({
                message: 'User recently changed password! Please log in again.'
            });
        }

        // GRANT ACESS TO PROTECTED ROUTE 
        req.device = await lookup(this_user, decoded);
        if (!req.device) return res.status(401).json({message:'Session ended. Sign in again.'});
        req.user = this_user;
        next();
    }
    catch (error) {
        console.log(error);
        console.log('Protect endpoint failed!');
        res.status(401).json({
            status: 'error',
            message: 'Session expired or invalid token. Please log in again.',
        });

    }

});