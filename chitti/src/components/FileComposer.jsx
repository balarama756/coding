import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { X, UploadSimple } from '@phosphor-icons/react'
import { ToggleDocumentModal, ToggleGifModal, ToggleMediaModal } from '../redux/slices/app'
import { sendAttachment } from '../utils/sendAttachment'
import { limit } from '../utils/filePayload'

export default function FileComposer() {
  const {modals,selectedGifUrl} = useSelector(s=>s.app)
  const chat = useSelector(s=>s.conversation.activeConversation)
  const type = modals.gif ? 'Giphy' : modals.media ? 'Media' : modals.doc ? 'Document' : null
  const dispatch = useDispatch()
  if (!type || !chat) return null
  const close = () => dispatch(type==='Giphy' ? ToggleGifModal({value:false,url:''}) :
    type==='Media' ? ToggleMediaModal(false) : ToggleDocumentModal(false))
  return <Picker key={chat._id+type} chat={chat} type={type} gif={selectedGifUrl} close={close} />
}

function Picker({chat,type,gif,close}) {
  const user = useSelector(s=>s.auth.user)
  const [file,setFile] = useState(null)
  const [preview,setPreview] = useState('')
  const [caption,setCaption] = useState('')
  const [busy,setBusy] = useState(false)
  const [progress,setProgress] = useState(0)
  const [error,setError] = useState('')
  useEffect(()=>{
    if (!file || type!=='Media') return
    const link = URL.createObjectURL(file)
    setPreview(link)
    return ()=>URL.revokeObjectURL(link)
  },[file,type])
  useEffect(()=>{
    const escape = e=>{if (!busy && e.key==='Escape') close()}
    document.addEventListener('keydown',escape)
    return ()=>document.removeEventListener('keydown',escape)
  },[busy,close])
  function select(files) {
    if (!files.length || busy) return
    const item=files[0]
    let reason=''
    if (files.length>1) reason='Choose one file at a time.'
    else if (!item.size || item.size>limit(type)*1024*1024) reason='Choose a nonempty file up to '+limit(type)+' MB.'
    else if (type==='Media' && !/^(image|video)\//.test(item.type)) reason='Choose an image or video, or use Files & Documents.'
    setError(reason)
    setFile(reason ? null : item)
  }
  const source=type==='Giphy'?gif:file
  async function submit(e) {
    e.preventDefault()
    if (busy || !source) return
    setBusy(true)
    setProgress(0)
    setError('')
    try {
      await sendAttachment(chat,user,type,source,caption,setProgress)
      close()
    } catch (err) {
      setError(err.message || 'Upload failed. Check your connection and try again.')
      setBusy(false)
    }
  }
  return <div className="fixed inset-0 z-999999 flex items-center justify-center bg-black/80 p-4">
    <form role="dialog" aria-modal="true" aria-label="Send attachment" onSubmit={submit}
      className="w-full max-w-lg space-y-4 overflow-y-auto rounded-xl bg-white p-5 dark:bg-boxdark" style={{maxHeight:'90dvh'}}>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-black dark:text-white">{type==='Giphy'?'Send GIF':type==='Media'?'Send a photo or video':'Send a file'}</h2>
        <button type="button" aria-label="Close" disabled={busy} onClick={close}><X size={24}/></button>
      </div>
      {type==='Giphy'? <img className="mx-auto max-h-64 max-w-full rounded-lg" src={gif} alt="Selected GIF"/> :
        <>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-stroke bg-gray-2 p-4 text-center dark:bg-boxdark-2"
            onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();select(e.dataTransfer.files)}}>
            <input type="file" className="sr-only" disabled={busy} accept={type==='Media'?'image/*,video/*':undefined}
              onChange={e=>{select(e.target.files);e.target.value=''}} />
            <UploadSimple size={25}/>
            <span className="max-w-full break-all">{file?file.name:'Choose a file or drop it here'}</span>
            <span className="text-sm">{file?'Tap to replace · ':''}{limit(type)} MB maximum</span>
          </label>
          {file && preview && (file.type.startsWith('video/') ?
            <video className="mx-auto max-h-52 max-w-full" src={preview} controls playsInline/> :
            <img className="mx-auto max-h-52 max-w-full" src={preview} alt="Preview"/>)}
        </>}
      <input className="w-full rounded-lg border border-stroke bg-transparent p-3 text-base" placeholder="Add a caption" maxLength={500}
        disabled={busy} value={caption} onChange={e=>setCaption(e.target.value)}/>
      {error && <p role="alert" className="text-red">{error}</p>}
      <button className="w-full rounded-lg bg-primary p-3 text-white disabled:opacity-50" disabled={busy||!source}>
        {busy?(progress && progress<100?'Uploading '+progress+'%':'Sending...'):'Send'}
      </button>
    </form>
  </div>
}
