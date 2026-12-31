import { useEffect, useState } from 'react'
import api from '../utils/axios'
import { openFile } from '../utils/filePayload'

export default function AttachmentView({ file, id, type }) {
  const [url,setUrl] = useState('')
  const [load,setLoad] = useState(type === 'Media' && file.mime?.startsWith('image/') && file.size < 4000000)
  const [error,setError] = useState(false)
  const [unsupported,setUnsupported] = useState(false)
  useEffect(()=>{
    if (!load || file.gif) return
    const controller = new AbortController()
    let local
    api.get('/attachments/'+id,{responseType:'arraybuffer',signal:controller.signal})
      .then(r=>openFile(r.data,file)).then(blob=>{
        if (controller.signal.aborted) return
        local = URL.createObjectURL(blob)
        setUrl(local)
      }).catch(()=>{if (!controller.signal.aborted) {setError(true);setLoad(false)}})
    return ()=>{controller.abort();if(local) URL.revokeObjectURL(local)}
  },[id,load,file])
  if (file.gif) return unsupported ? <p>GIF unavailable</p> :
    <img className="max-h-80 max-w-full rounded-lg" src={file.gif} referrerPolicy="no-referrer" loading="lazy" alt="GIF" onError={()=>setUnsupported(true)} />
  const name=file.name.replace(/[\/\\\u0000-\u001f]/g,'_')
  return <div className="max-w-full space-y-2 break-all">
    {url && !unsupported && type==='Media' && (file.mime.startsWith('video/') ?
      <video className="max-h-80 max-w-full" controls playsInline src={url} onError={()=>setUnsupported(true)} /> :
      <img className="max-h-80 max-w-full rounded-lg" src={url} alt={name} onError={()=>setUnsupported(true)} />)}
    {url && type==='Audio' && <audio className="max-w-full" src={url} controls />}
    <p className="text-sm">{name} · {Math.ceil(file.size/1024)} KB</p>
    {url ? <a className="underline" href={url} download={name}>Download</a> :
      <button type="button" disabled={load} className="underline" onClick={()=>{setError(false);setLoad(true)}}>
        {load?'Loading...':error?'Retry download':type==='Document'?'Prepare download':'Load media'}
      </button>}
  </div>
}
