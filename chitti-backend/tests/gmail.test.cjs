const test = require('node:test');
const assert = require('node:assert/strict');
const mail = require('../services/mailer');
Object.assign(process.env, { MAIL_PROVIDER:'gmail', GMAIL_CLIENT_ID:'client', GMAIL_CLIENT_SECRET:'secret',
    GMAIL_REFRESH_TOKEN:'refresh', GMAIL_USER:'sender@example.com' });

test('Gmail sends verification and reset messages to the intended user', async t => {
    const bodies = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (url === 'https://oauth2.googleapis.com/token') {
            assert.equal(options.body.get('grant_type'), 'refresh_token');
            return Response.json({access_token:'access'});
        }
        assert.equal(url,'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
        assert.equal(options.headers.Authorization,'Bearer access');
        const raw = Buffer.from(JSON.parse(options.body).raw,'base64url').toString();
        assert.match(raw,/To: user@example.com\r\n/);
        bodies.push(Buffer.from(raw.split('\r\n\r\n')[1],'base64').toString());
        return Response.json({id:'1'});
    });
    await mail({email:'user@example.com',otp:'2345'});
    await mail({email:'user@example.com',resetLink:'https://example.com/reset#abc'});
    assert.match(bodies[0],/2345/);
    assert.match(bodies[1],/reset#abc/);
});
test('expired credentials stop delivery without exposing secrets', async t => {
    const logs=[];
    t.mock.method(console,'error',(...args)=>logs.push(args.join(' ')));
    const request=t.mock.method(globalThis,'fetch',async()=>Response.json({error:'invalid_grant',error_description:'secret'},{status:400}));
    await assert.rejects(mail({email:'user@example.com',otp:'2345'}));
    assert.equal(request.mock.callCount(),1);
    assert.match(logs.join(' '),/expired/);
    assert.doesNotMatch(logs.join(' '),/secret|2345/);
});
