import { readTicket } from '../utils/qrLink'
import { useEffect, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import jsQR from 'jsqr'
import api from '../utils/axios'
import { setAuthToken } from '../utils/api'
import { connectSocket } from '../utils/socket'
import { loginSuccess } from '../redux/slices/auth'
import { saveStoredKeys, slot } from '../utils/e2ee'
import { newDeviceIdentity } from '../utils/linkDevice'

export default function ScanDevice({ close, ticket }) {
  const camera = useRef(null)
  const [code,setCode] = useState('')
  const [error,setError] = useState('')
  const dispatch = useDispatch()
  const navigate = useNavigate()
  useEffect(() => {
    let active = true, stream, timer
    const stop = () => stream?.getTracks().forEach(track => track.stop())
    function fail(err) {
      stop()
      if (active) setError(err?.httpStatus ? err.message : 'Link failed. Check your connection and browser storage, then try again.')
    }
    async function pair(ticket) {
      stop()
      const identity = await newDeviceIdentity()
      const {data} = await api.post('/devices/scan',{ticket,publicKey:identity.publicKeyJwk})
      if (!active) return
      setCode(data.code)
      async function poll() {
        const {data:result} = await api.post('/devices/redeem',{ticket,claim:data.claim})
        if (!active) return
        if (result.waiting) {
          timer = setTimeout(()=>poll().catch(fail),1500)
          return
        }
        const {token,user,history} = result
        if (identity.publicKeyJwk !== user.deviceKey) throw Error('Unexpected device')
        await saveStoredKeys(slot(user._id,user.deviceKey),{...identity,history})
        if (!active) return
        setAuthToken(token)
        connectSocket(token)
        dispatch(loginSuccess({token,user}))
        navigate('/dashboard',{replace:true})
      }
      await poll()
    }
    async function start() {
      stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false})
      if (!active) return stop()
      const video = camera.current
      video.srcObject = stream
      await video.play()
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d',{willReadFrequently:true})
      function scan() {
        if (!active) return
        if (video.videoWidth && video.readyState>=2) {
          canvas.width = Math.min(720,video.videoWidth)
          canvas.height = Math.round(canvas.width * video.videoHeight / video.videoWidth)
          context.drawImage(video,0,0,canvas.width,canvas.height)
          const pixels = context.getImageData(0,0,canvas.width,canvas.height)
          const result = jsQR(pixels.data,pixels.width,pixels.height)
          const found = readTicket(result?.data,window.location.origin)
          if (found) { pair(found).catch(fail); return }
        }
        timer = setTimeout(scan,180)
      }
      scan()
    }
    if (ticket) pair(ticket).catch(fail)
    else start().catch(()=>{stop();if(active)setError('Allow camera access in your browser or sign in with your email.')})
    return () => { active=false; clearTimeout(timer); stop() }
  },[dispatch,navigate,ticket])
  return <main className="mx-auto max-w-md space-y-5 p-6">
    <h1 className="text-2xl font-bold text-black dark:text-white">Link this device</h1>
    {error ? <p role="alert" className="text-red">{error}</p> : code ? <>
      <strong className="text-3xl tracking-widest">{code}</strong>
      <p>Check that the numbers match, then approve on your original device. Keep this page open.</p>
    </> : ticket ? <p>Checking link...</p> : <>
      <p>On your own computer, open Profile &gt; Linked devices &gt; Link a device. Scan only the QR code you created.</p>
      <video className="max-h-[55dvh] w-full rounded-xl bg-black" ref={camera} muted playsInline autoPlay />
    </>}
    <button className="text-primary" onClick={close}>Back to email sign-in</button>
  </main>
}
