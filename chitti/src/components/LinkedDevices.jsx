import { qrLink } from '../utils/qrLink'
﻿import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { QRCodeSVG } from 'qrcode.react'
import api from '../utils/axios'
import { getConversations } from '../utils/api'
import { localIdentity } from '../utils/e2ee'
import { encryptedHistory } from '../utils/linkDevice'
import { answerRotation } from '../utils/keyBackup'

const primary = 'rounded-lg bg-primary px-4 py-3 text-white disabled:opacity-50'
export default function LinkedDevices({ manual }) {
  const user = useSelector(s => s.auth.user)
  const [devices, setDevices] = useState([])
  const [ticket, setTicket] = useState('')
  const [request, setRequest] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [transfer, setTransfer] = useState(true)
  const refresh = () => api.get('/devices').then(r => setDevices(r.data))
  useEffect(() => { refresh().catch(() => setNotice('Failed to load devices. Sign in again.')) }, [])
  useEffect(() => {
    if (!ticket) return
    let active = true, timer
    async function poll() {
      try {
        const { data } = await api.post('/devices/status', { ticket })
        if (!active) return
        if (data.state === 'scanned') setRequest(data)
        if (data.state !== 'approved') timer = setTimeout(poll, 1500)
      } catch {
        if (active) { setNotice('Link expired. Generate another QR code.'); setTicket(''); setRequest(null) }
      }
    }
    poll()
    return () => { active = false; clearTimeout(timer) }
  }, [ticket])

  async function run(action) {
    setBusy(true)
    setNotice('')
    try { await action() } catch (err) { setNotice(err?.httpStatus ? err.message : 'Could not complete linking. Please try again.') }
    finally { setBusy(false) }
  }
  async function start() {
    if (!(await localIdentity(user._id, user.publicKey))) {
      setNotice('Use the original browser or restore your chat key under Chat recovery first.')
      return
    }
    setRequest(null)
    setTicket((await api.post('/devices/start')).data.ticket)
  }
  async function approve() {
    const identity = await localIdentity(user._id,user.publicKey)
    const chats = transfer ? (await getConversations()).data.conversation : []
    const history = await encryptedHistory(user, chats, request.publicKey)
    const proof = await answerRotation(user._id, identity.privateKey, request.challenge)
    await api.post('/devices/approve', { ticket, code:request.code, publicKey:request.publicKey, proof, history })
    setTicket('')
    setRequest(null)
    setNotice('Approved. Keep the new device open to finish sign-in.')
    setTimeout(() => refresh().catch(() => {}), 3000)
  }
  function logout(id) {
    if (!window.confirm('Sign out ' + (id === 'others' ? 'all other devices' : 'this device') + '?')) return
    run(async () => { await api.post('/devices/logout',{id}); await refresh() })
  }
  return <section className="max-w-xl space-y-5">
    <h2 className="text-xl font-semibold text-black dark:text-white">Linked devices</h2>
    {notice && <p role="status">{notice}</p>}
    {user.deviceKey && <p>This device is linked by QR. Use your original browser to approve another device.</p>}
    {!user.deviceKey && (!ticket ? <>
      <p>Scan with your phone camera and open the Chati link, or choose Scan QR code on the Chati sign-in page.</p>
      <button className={primary} disabled={busy} onClick={() => run(start)}>Link a device</button>
    </> : <div className="space-y-4 rounded-lg border border-stroke p-4">
      {request ? <>
        <p>Link {request.label}? Approve only if this number matches your phone.</p>
        <strong className="block text-3xl tracking-widest">{request.code}</strong>
        <label className="flex items-start gap-2"><input type="checkbox" checked={transfer} onChange={e=>setTransfer(e.target.checked)} />
          Transfer up to 100 recent readable direct texts, subject to size limits.</label>
        <button className={primary} disabled={busy} onClick={() => run(approve)}>Numbers match · Approve</button>
      </> : <>
        <QRCodeSVG className="h-auto max-w-full" size={256} marginSize={4} value={qrLink(window.location.origin, ticket)} />
        <p>Expires in 60 seconds. Keep this code private.</p>
      </>}
      <button disabled={busy} className="ml-3 text-primary" onClick={() => run(async () => {
        await api.post('/devices/cancel',{ticket}); setTicket(''); setRequest(null)
      })}>Cancel</button>
    </div>)}
    <button className="text-primary" onClick={manual}>Use manual chat recovery</button>
    <div className="divide-y divide-stroke">
      {devices.map(d => <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-4">
        <div><strong>{d.label}</strong> {d.current ? '(This device)' : d.linked ? '(QR)' : ''}
          <p className="text-sm">Signed in {new Date(d.created).toLocaleString()}</p></div>
        {!d.current && <button className="text-red" disabled={busy} onClick={()=>logout(d.id)}>Sign out</button>}
      </div>)}
    </div>
    {devices.length>1 && <button className="text-red" disabled={busy} onClick={()=>logout('others')}>Sign out all other devices</button>}
  </section>
}
