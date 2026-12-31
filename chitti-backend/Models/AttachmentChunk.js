const mongoose = require('mongoose');
const { Schema } = mongoose;
const PART = 4 * 1024 * 1024;
const schema = new Schema({
    upload: String, owner: Schema.Types.ObjectId, chat: Schema.Types.ObjectId,
    index: Number, length: Number, bytes: { type: Buffer, select: false },
    expires: {type: Date, expires: 0},
});
schema.index({upload:1,index:1},{unique:true});
const Chunk = mongoose.model('AttachmentChunk',schema);
const validId = id => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id);

async function commitUpload(upload, owner, chat, type) {
    if (!validId(upload)) return false;
    const filter = {upload, owner, chat, expires:{$gt:new Date()}};
    const parts = await Chunk.find(filter).sort({index:1});
    const size = parts.reduce((total,part)=>total+part.length,0);
    const max = type === 'Document' ? 64 : 16;
    if (!parts.length || size <= 16 || size > max*1024*1024+16 ||
        parts.some((p,i)=>p.index!==i || (i<parts.length-1 && p.length!==PART))) return false;
    const update = await Chunk.updateMany(filter,{$unset:{expires:1}});
    return update.modifiedCount === parts.length;
}
module.exports = { Chunk, PART, validId, commitUpload };
