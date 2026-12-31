const router = require('express').Router();

const authRoutes = require('./auth');
const userRoutes = require('./user');

router.use('/attachments', require('./attachments'));
router.use('/devices', require('./devices'));
router.use('/auth', authRoutes);
router.use('/user', userRoutes);


module.exports = router;