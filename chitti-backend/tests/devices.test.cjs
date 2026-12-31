const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { Device, issue, random } = require('../utilities/devices');
const User = require('../Models/User');

test('QR sign-in is short-lived, single-use, approved, and individually revocable',async t=>{
    process.env.TOKEN_KEY = random();
    const app = require('../app');
    const Pair = require('mongoose').model('Pair');
    const {prepareBackup, unlockBackup, answerRotation} = await import('../../chitti/src/utils/keyBackup.js');
    const user = new User({verified:true});
    const original = await prepareBackup(user.id);
    user.publicKey = original.publicKey;
    const laptop = await unlockBackup(user.id, original, original.code);
    const phone = await prepareBackup(user.id);
    const publicKey = phone.publicKey;

    // Only storage is mocked. Exercise the actual middleware and route handlers.
    function matches(doc,filter) {
        return Object.entries(filter).every(([k,v])=>{
            if(v?.$gt) return doc[k]>v.$gt;
            if(v?.$in) return v.$in.includes(doc[k]);
            if(v && Object.hasOwn(v,'$ne')) return doc[k]!=v.$ne;
            return String(doc[k])===String(v);
        });
    }
    const rows = new Map();
    for(const model of [Pair,Device]){
        const records = new Set();
        rows.set(model,records);
        model.create = async value=>records.add(new model(value));
        model.findOne = model.exists = async filter=>[...records].find(r=>matches(r,filter));
        model.find = filter=>{
            const list=[...records].filter(r=>matches(r,filter));
            list.sort=()=>list;
            return list;
        };
        model.countDocuments = async filter=>model.find(filter).length;
        model.deleteMany = async filter=>model.find(filter).forEach(r=>records.delete(r));
        model.findOneAndUpdate = async (filter,update)=>{
            const row=model.find(filter)[0];
            if(row) Object.assign(row,update.$set);
            return row;
        };
        model.findOneAndDelete = async filter=>{
            const row=model.find(filter)[0];
            records.delete(row);
            return row;
        };
    }
    User.findById = User.findOne = async()=>user;
    const token = await issue(user,'Laptop');
    const server=app.listen(0,'127.0.0.1');
    t.after(()=>server.close());
    await once(server,'listening');
    async function call(path,body,auth=token,status=200) {
        const response=await fetch('http://127.0.0.1:'+server.address().port+'/devices'+path,{
            method:body?'POST':'GET', body:JSON.stringify(body),
            headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})}
        });
        assert.equal(response.status,status,path);
        return response.json();
    }
    const expired = await call('/start',{});
    for(const row of rows.get(Pair)) row.expires=new Date(0);
    await call('/scan',{...expired,publicKey},null,410);
    const qr=await call('/start',{});
    const scan=await call('/scan',{...qr,publicKey},null);
    await call('/scan',{...qr,publicKey},null,410);
    const redeem={...qr,claim:scan.claim};
    assert.equal((await call('/redeem',redeem,null)).waiting,true);
    const status=await call('/status',qr);
    const proof=await answerRotation(user.id,laptop.privateKey,status.challenge);
    const approval={...qr,code:scan.code,publicKey,proof,history:'encrypted'};
    await call('/approve',{...approval,code:'wrong'},token,410);
    await call('/approve',{...approval,proof:random()},token,410);
    await call('/approve',approval);
    await call('/redeem',{...qr,claim:random()},null,410);
    const linked=await call('/redeem',redeem,null);
    await call('/redeem',redeem,null,410);
    const devices=await call('',undefined,linked.token);
    assert.equal(devices.length,2);
    await call('/logout',{id:devices.find(d=>d.current).id});
    await call('',undefined,linked.token,401);
    await issue(user,'Another browser');
    await call('/logout',{id:'others'});
    assert.equal((await call('')).length,1);
});
