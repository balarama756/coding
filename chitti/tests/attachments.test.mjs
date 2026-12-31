import test from 'node:test'
import assert from 'node:assert/strict'
import {sealFile,openFile,unpack,prefix,safeGif} from '../src/utils/filePayload.js'
import {qrLink,readTicket} from '../src/utils/qrLink.js'

test('new camera links and existing Chati QR codes work only for this origin',()=>{
  const origin='https://example.com',ticket='X'.repeat(43)
  const link=qrLink(origin,ticket)
  assert.equal(readTicket(link,origin),ticket)
  assert.equal(readTicket('chati:link:v1:'+ticket,origin),ticket)
  assert.equal(readTicket(link,'https://different.example'),null)
  assert.equal(readTicket(link+'broken',origin),null)
  assert.equal(new URL(link).search,'')
})
test('media types, captions and files round trip with integrity checks',async()=>{
  for(const mime of ['image/png','image/gif','video/mp4','audio/webm','application/pdf']){
    const type=mime.startsWith('audio')?'Audio':mime.startsWith('application')?'Document':'Media'
    const {bytes,meta}=await sealFile(new File(['example'],'sample',{type:mime}),type)
    const packet=unpack(prefix+JSON.stringify({...meta,caption:'test'}))
    assert.equal(packet.caption,'test')
    assert.equal(await (await openFile(bytes,packet)).text(),'example')
    new Uint8Array(bytes)[0]^=1
    await assert.rejects(openFile(bytes,packet))
  }
  await assert.rejects(sealFile({size:17*1024*1024},'Media'))
  assert.equal(safeGif('https://media2.giphy.com/media/abc/giphy.gif'),true)
  assert.equal(safeGif('https://media.giphy.com.example.net/file.gif'),false)
})
