const router = require('express').Router();
const rateLimit = require('express-rate-limit');

const authController = require('../controllers/authController');

const authLimiter = rateLimit({
    max: 20,
    windowMs: 15 * 60 * 1000,
    message: {
        status: 'error',
        message: 'Too many authentication attempts. Please try again in 15 minutes.',
    },
    standardHeaders: true,
    legacyHeaders: false,
});

router.post('/signup', authLimiter, authController.register, authController.sendOTP);
router.post('/resend-otp', authLimiter, authController.resendOTP);
router.post('/verify', authLimiter, authController.verifyOTP);
router.post('/login', authLimiter, authController.login);

module.exports = router;

// http://localhost:8000/auth/signup => METHOD: POST