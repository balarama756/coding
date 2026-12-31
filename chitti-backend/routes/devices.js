const {challengeFor,proofDigest}=require('../utilities/chatRotation');
const router = require('express').Router();
const mongoose = require('mongoose');
const { randomInt, createPublicKey } = require('node:crypto');
const { Device, issue, label, random, digest, active } = require('../utilities/devices');
const { protect } = require('../controllers/authController');
const User = require('../Models/User');
const Conversation = require('../Models/Conversation');
const wrap = require('../utilities/catchAsync');
const limit = require('express-rate-limit');
const Pair = mongoose.model('Pair', new mongoose.Schema({
    _id: String, owner: mongoose.Schema.Types.ObjectId, sid: String, version: Number,
    expires: { type: Date, expires: 0 }, state: String, code: String,
    challenge: Object, proofHash: String, primary: String, claim: String, label: String, publicKey: String, history: String,
}));
const live = () => ({ expires: { $gt: new Date() } });
const expired = res => res.status(410).json({ message: 'Link expired or already used. Start again.' });
const valid = s => typeof s === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s);
const handler = fn => wrap(async (req,res) => {
    if (!valid(req.body.ticket)) return expired(res);
    return fn(req,res,{ _id: digest(req.body.ticket), ...live() });
});
router.use((req,res,next) => { res.set('Cache-Control','no-store'); next(); });
router.use(limit({ windowMs: 60000, max: 240 }));
router.post('/scan', limit({windowMs:60000,max:12}), handler(async (req,res,filter) => {
    const { publicKey } = req.body;
    try {
        if (typeof publicKey !== 'string' || publicKey.length > 500) return expired(res);
        const key = JSON.parse(publicKey);
        if (key.crv !== 'P-256' || key.kty !== 'EC' || key.ext !== true || !Array.isArray(key.key_ops) ||
            key.key_ops.length || Object.keys(key).some(k => !['crv','kty','ext','key_ops','x','y'].includes(k)) ||
            !valid(key.x) || !valid(key.y)) return expired(res);
        createPublicKey({key,format:'jwk'});
    } catch { return expired(res); }
    const waiting = await Pair.findOne({...filter,state:'waiting'});
    if (!waiting) return expired(res);
    const check = await challengeFor(String(waiting.owner),waiting.primary,publicKey,waiting._id);
    const claim = random();
    const pair = await Pair.findOneAndUpdate({ ...filter, state:'waiting' }, { $set:{
        state:'scanned', challenge:check.challenge, proofHash:check.digest, claim:digest(claim), publicKey, label:label(req.get('user-agent')),
        code:String(randomInt(100000,1000000)),
    } },{new:true});
    if (!pair) return expired(res);
    res.json({claim, code:pair.code});
}));

router.post('/redeem', handler(async (req,res,filter) => {
    if (!valid(req.body.claim)) return expired(res);
    filter.claim = digest(req.body.claim);
    const pair = await Pair.findOneAndDelete({...filter,state:'approved'});
    if (!pair) return await Pair.exists({...filter,state:'scanned'}) ? res.json({waiting:true}) : expired(res);
    const user = await User.findOne({_id:pair.owner, verified:true});
    if (!user || user.sessionVersion !== pair.version || !await Device.exists({...active(user),_id:pair.sid})) return expired(res);
    const token = await issue(user,pair.label,pair.publicKey);
    res.json({token, history:pair.history, user:{_id:user.id,name:user.name,email:user.email,
        publicKey:user.publicKey,deviceKey:pair.publicKey}});
}));

router.use(protect);
router.get('/',wrap(async (req,res)=>{
    const devices = await Device.find(active(req.user)).sort({createdAt:-1});
    res.json(devices.map(d=>({id:d.id,label:d.label,linked:!!d.publicKey,current:d.id===req.device.id,created:d.createdAt})));
}));
router.post('/logout',wrap(async(req,res)=>{
    const filter=active(req.user);
    if(req.body.id==='others') filter._id={$ne:req.device.id};
    else if(req.body.id==='current') filter._id=req.device.id;
    else if(valid(req.body.id)) filter._id=req.body.id;
    else return res.sendStatus(400);
    const devices=await Device.find(filter);
    const ids=devices.map(d=>d.id);
    await Device.deleteMany({...filter,_id:{$in:ids}});
    await Pair.deleteMany({sid:{$in:ids}});
    for(const id of ids){
        const room='device:'+id;
        req.app.get('io')?.to(room).emit('session-revoked');
        req.app.get('io')?.in(room).disconnectSockets(true);
    }
    res.json({success:true});
}));

router.get('/keys/:conversation',wrap(async(req,res)=>{
    const chat=await Conversation.findOne({_id:req.params.conversation,participants:req.user._id,isGroup:{$ne:true}})
        .populate('participants','publicKey sessionVersion');
    if(!chat || chat.participants.length!==2) return res.sendStatus(404);
    const keys=await require('../utilities/devices').chatKeys(chat.participants);
    res.json({keys});
}));

router.post('/start',limit({windowMs:60000,max:6}),wrap(async(req,res)=>{
    if(req.device.publicKey || !req.user.publicKey) return res.status(403).json({message:'Use your primary browser.'});
    const ticket=random();
    await Pair.deleteMany({sid:req.device.id});
    await Pair.create({_id:digest(ticket),sid:req.device.id,owner:req.user._id,version:req.user.sessionVersion,primary:req.user.publicKey,
        state:'waiting',expires:new Date(Date.now()+60000)});
    res.json({ticket});
}));
router.post('/status',handler(async(req,res,filter)=>{
    const pair=await Pair.findOne({...filter,sid:req.device.id});
    if(!pair) return expired(res);
    res.json({state:pair.state,challenge:pair.challenge,code:pair.code,label:pair.label,publicKey:pair.publicKey});
}));
router.post('/cancel',handler(async(req,res,filter)=>{
    await Pair.deleteOne({...filter,sid:req.device.id});
    res.json({success:true});
}));
router.post('/approve',handler(async(req,res,filter)=>{
    const {code,history,publicKey}=req.body;
    if(typeof code!=='string' || typeof publicKey!=='string' || typeof history!=='string' ||
        history.length>400000 || !/^[A-Za-z0-9_.-]+$/.test(history)) return expired(res);
    if(await Device.countDocuments({...active(req.user),publicKey:{$ne:null}})>=8)
        return res.status(400).json({message:'Sign out an old linked device first.'});
    if (!valid(req.body.proof)) return expired(res);
    const proofHash=proofDigest(req.user.id,req.user.publicKey,publicKey,filter._id,req.body.proof);
    const pair=await Pair.findOneAndUpdate({...filter,sid:req.device.id,state:'scanned',code,publicKey,proofHash},
        {$set:{state:'approved',history}});
    if(!pair) return expired(res);
    res.json({success:true});
}));
module.exports=router;
