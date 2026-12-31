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

const recovery = require('../controllers/passwordReset');
router.use(authLimiter);
router.post('/reset-password', recovery.resetPassword);
router.use((req, res, next) => {
    const path = req.path.toLowerCase().replace(/\/$/, '');
    const { email, password, otp } = req.body || {};
    if (typeof email !== 'string' || !require('validator').isEmail(email) ||
        (path === '/login' && typeof password !== 'string') ||
        (path === '/verify' && !/^[0-9]{4}$/.test(String(otp)))) {
        return res.status(400).json({ status: 'error', message: 'Invalid credentials' });
    }
    if (path === '/signup' && !require('../utilities/authConfig').validPassword(password)) {
        return res.status(400).json({ status: 'error', message: 'Use at least 15 characters and at most 72 UTF-8 bytes.' });
    }
    next();
});

router.post('/forgot-password', recovery.requestReset);
router.post('/signup', authController.register, authController.sendOTP);
router.post('/resend-otp', authController.resendOTP);
router.post('/verify', authController.verifyOTP);
router.post('/login', authController.login);

module.exports = router;

// http://localhost:8000/auth/signup => METHOD: POST