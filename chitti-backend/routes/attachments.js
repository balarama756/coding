const express = require('express');
const router = express.Router();
const { pipeline } = require('node:stream/promises');
const { Chunk, PART, validId } = require('../Models/AttachmentChunk');
const Conversation = require('../Models/Conversation');
const Message = require('../Models/Message');
const wrap = require('../utilities/catchAsync');

router.use(require('../controllers/authController').protect);
router.put('/:chat/:upload/:index', require('express-rate-limit')({max:64,windowMs:60000}),
    wrap(async (req,res,next)=>{
        const {chat,upload,index} = req.params;
        if (!validId(upload) || !/^[a-f0-9]{24}$/.test(chat) || !/^([0-9]|1[0-6])$/.test(index) ||
            !req.is('application/octet-stream')) return res.sendStatus(400);
        if (!await Conversation.exists({_id:chat,participants:req.user._id})) return res.sendStatus(403);
        next();
    }),
    express.raw({type:'application/octet-stream',limit:PART,inflate:false}),
    wrap(async (req,res)=>{
        const {chat,upload,index} = req.params;
        const bytes=req.body;
        if(!Buffer.isBuffer(bytes) || !bytes.length || (+index===16 && bytes.length>16)) return res.sendStatus(400);
        try {
            await Chunk.create({chat,upload,index:+index,owner:req.user._id,bytes,length:bytes.length,
                expires:new Date(Date.now()+3600000)});
            res.sendStatus(201);
        } catch (err) {
            if (err.code===11000) return res.sendStatus(409);
            throw err;
        }
    }));

router.get('/:message',wrap(async (req,res)=>{
    const id=req.params.message;
    if(!/^[a-f0-9]{24}$/.test(id)) return res.sendStatus(400);
    const message=await Message.findOne({_id:id,deletedFor:{$ne:req.user._id}}).select('upload author content');
    if(!message?.content || !validId(message.upload)) return res.sendStatus(404);
    const chat=await Conversation.findOne({messages:id,participants:req.user._id}).select('_id');
    if(!chat) return res.sendStatus(403);
    const files=Chunk.find({chat:chat._id,upload:message.upload,owner:message.author,expires:{$exists:false}})
        .select('+bytes').sort({index:1}).cursor({batchSize:1});
    res.set({'Content-Type':'application/octet-stream','Cache-Control':'private, no-store',
        'Content-Disposition':'attachment'});
    const first = await files.next();
    if (!first) return res.sendStatus(404);
    async function* readParts() {
        let index=0;
        try {
            for (let part=first; part; part=await files.next()) {
                if (part.index!==index++) throw Error('Incomplete attachment');
                yield part.bytes;
            }
        } finally { await files.close(); }
    }
    await pipeline(readParts(),res);
}));
module.exports=router;
