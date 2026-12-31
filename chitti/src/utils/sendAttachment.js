import api from './axios'
import { getSocket } from './socket'
import { conversationKeys, deviceText } from './e2ee'
import { prefix, sealFile, partSize, safeGif } from './filePayload'

export async function sendAttachment(chat,user,type,source,caption='',progress=()=>{}) {
  const socket = getSocket()
  if (!socket?.connected || !chat || !user) throw Error('Reconnect to the chat before sending.')
  const peer = chat.participants.find(p=>p._id !== user._id)
  if (!chat.isGroup && (!peer?.publicKey || !user.publicKey)) throw Error('Open Chat recovery on your original browser to check your chat key.');
  const key = !chat.isGroup && await conversationKeys(user._id,user.publicKey,peer?.publicKey,
    peer?.previousPublicKeys,user.previousPublicKeys,user.deviceKey)
  if (!chat.isGroup && !key?.send) throw Error('Link this browser under Profile > Chat recovery before sending.')
  let upload, meta
  if (type === 'Giphy') {
    if (!safeGif(source)) throw Error('Choose a GIF from GIPHY.')
    meta = {name:'GIF', gif:source}
  } else {
    const sealed = await sealFile(source,type)
    meta = sealed.meta
    upload = crypto.randomUUID().replaceAll('-','')
    for (let offset=0; offset<sealed.bytes.byteLength; offset+=partSize) {
      const part = sealed.bytes.slice(offset,offset+partSize)
      await api.put('/attachments/'+chat._id+'/'+upload+'/'+offset/partSize,part,
        { headers:{'Content-Type':'application/octet-stream'}, timeout:120000 })
      progress(Math.round(100*(offset+part.byteLength)/sealed.bytes.byteLength))
    }
  }
  let content = prefix + JSON.stringify({...meta,caption:caption.trim()})
  let devices
  if (!chat.isGroup) {
    devices = (await api.get('/devices/keys/'+chat._id)).data.keys
    content = await deviceText(content,key,devices)
  }
  if (!socket.connected) throw Error('Disconnected. Reconnect and try again.')
  await new Promise((resolve,reject)=>{
    socket.timeout(20000).emit('new-message',{
      conversationId:chat._id, senderKey:user.publicKey,peerKey:peer?.publicKey,devices,
      message:{type,content,upload}
    },(err,result)=>{
      if (err) reject(Error('Delivery unconfirmed. Check the chat before retrying.'))
      else if (result?.sent) resolve()
      else reject(Error(result?.error || 'Chat keys changed. Reload before retrying.'))
    })
  })
}
