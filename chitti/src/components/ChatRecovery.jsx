import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import api from '../utils/axios'
import { localIdentity, saveStoredKeys, slot } from '../utils/e2ee'
import { answerRotation, prepareBackup, unlockBackup } from '../utils/keyBackup'

const button = 'rounded-lg bg-primary px-5 py-3 font-medium text-white disabled:opacity-50'
const field = 'mt-2 block w-full rounded-lg border border-stroke bg-transparent p-3 dark:border-strokedark'

export default function ChatRecovery() {
  const id = useSelector(state => state.auth.user?._id)
  const [state, setState] = useState(null)
  const [draft, setDraft] = useState(null)
  const [resetMode, setResetMode] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [copied, setCopied] = useState(false)
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(draft.code)
      setCopied(true)
      setError('')
    } catch {
      setError('Select the code below and copy it manually.')
    }
  }

  async function generate(isReset = false) {
    setBusy(true)
    setError('')
    try {
      setResetMode(isReset)
      setConfirmReset(false)
      setDraft(await prepareBackup(id))
      setCopied(false)
    } catch { setError('Unable to generate a new code. Try again.') }
    finally { setBusy(false) }
  }

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    api.get('/user/key-backup').then(async ({ data }) => {
      const linked = !!(await localIdentity(id, data.publicKey))
      if (live) setState({ ...data, linked })
    }).catch(() => { if (live) setError('Could not load your keys. Reload this page and try again.') })
    return () => { live = false }
  }, [id])

  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (!state.backup && !draft) return generate(false)
    if (resetMode && !confirmReset) return setError('Confirm that you saved your new code and understand old messages stay unreadable.')
    setError('')
    setBusy(true)
    try {
      const code = form.get('code').trim()
      if (draft && draft.code !== code) return setError('Enter the exact code you saved.')
      const source = draft || state
      const identity = await unlockBackup(id, source, code)
      await saveStoredKeys(slot(id, source.publicKey), identity)
      if (draft) {
        const update = { publicKey: draft.publicKey, previous: state.publicKey, backup: draft.backup }
        const password = form.get('password')
        if (resetMode) {
          await api.post('/user/key-backup/reset', { ...update, password, confirmReset: true })
        } else if (state.backup) {
          const current = await localIdentity(id, state.publicKey)
          if (!current) return setError('Use a browser that still has your current chat key.')
          const { data } = await api.post('/user/key-backup/challenge', update)
          const proof = await answerRotation(id, current.privateKey, data)
          await api.put('/user/key-backup', { ...update, password, proof })
        } else {
          await api.post('/user/key-backup', { ...update, password })
        }
      }
      window.location.assign('/dashboard')
    } catch (err) {
      setError(err instanceof Error ? 'Check the code and browser storage, then try again.' :
        err?.message || 'Could not confirm the update. Reload to check your backup before retrying.')
    } finally { setBusy(false) }
  }

  return <section className="max-w-xl space-y-4 break-words">
    <h2 className="text-xl font-semibold text-black dark:text-white">Chat recovery</h2>
    {error && <p role="alert" className="text-red">{error}</p>}
    {!state ? <p>Checking this browser…</p> : !state.publicKey ? <p>Reload after your chat key is registered.</p> :
      state.backup && state.linked && !draft ? <>
        <p>This browser is linked. To link your phone, sign in there and enter your saved code under Profile &gt; Chat recovery.</p>
        <p>Lost your code? Generate a replacement here. Nothing changes until you confirm with your password and activate the new key.</p>
        <button type="button" className={button} disabled={busy} onClick={() => generate(false)}>Generate new recovery code</button>
      </> :
      <form onSubmit={submit} className="space-y-5">
        {(!state.backup || draft) && <>
          {resetMode ?
            <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
              <strong>Starting fresh:</strong> Older encrypted messages cannot be decrypted without the original browser or previous code. Your contacts will be notified that your chat key changed, and all new messages will use this new key.
            </p> :
            state.backup ?
              <p>Activating replaces the backup and chat key. The previous code will no longer link devices. Enter this new code on each other device for future messages.</p> :
              <p>Set up an encrypted backup for future direct messages. This replaces your current chat key. Other browsers will need the recovery code.</p>}
          {!resetMode && <p>Older messages still need the original browser. Keep its site data. A password reset cannot restore your chat key.</p>}
          {!state.linked && !resetMode && <p className="font-semibold">This browser lacks the original key. Use the original browser for setup if available.</p>}
          {draft && <>
            <p>Save this code in a password manager. It appears only once. Anyone with the code and your backup can read your encrypted texts.</p>
            <code className="block select-all break-all rounded-lg bg-gray-2 p-4 dark:bg-boxdark-2">{draft.code}</code>
            <div className="flex flex-wrap gap-3">
              <button type="button" className={button} onClick={copyCode} aria-live="polite">
                {copied ? 'Copied' : 'Copy code'}
              </button>
              <button type="button" className="px-2 py-3 text-primary" disabled={busy} onClick={() => generate(resetMode)}>Generate new code</button>
            </div>
            <label className="block">Current account password
              <input className={field} name="password" type="password" autoComplete="current-password" required />
            </label>
          </>}
        </>}
        {(draft || state.backup) && <label className="block">{draft ? 'Confirm your saved code' : 'Enter your recovery code from the original device'}
          <input className={field} key={draft?.publicKey || "restore"} name="code" type="password" autoCapitalize="none" spellCheck={false} autoComplete="off" required />
        </label>}
        {resetMode && draft && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={confirmReset} onChange={e => setConfirmReset(e.target.checked)} />
            <span>I understand older encrypted messages cannot be recovered, and I have saved my new recovery code.</span>
          </label>
        )}
        <button className={button} disabled={busy}>{busy ? 'Please wait…' : resetMode ? 'Reset key & start fresh' : draft ? 'Activate new chat key' : state.backup ? 'Link this browser' : 'Generate recovery code'}</button>
        {draft && <button type="button" className="ml-3 px-3 py-3 text-primary" disabled={busy}
          onClick={() => { setDraft(null); setResetMode(false); setConfirmReset(false); setError(''); setCopied(false) }}>Cancel</button>}
        {state.backup && !state.linked && !draft && (
          <div className="mt-6 space-y-3 border-t border-stroke pt-5 dark:border-strokedark">
            <h3 className="text-base font-medium text-black dark:text-white">Lost your original browser and recovery code?</h3>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Just like WhatsApp, old encrypted messages cannot be decrypted without your original device or recovery code. You can reset your chat key to start fresh for new messages and generate a new recovery code.
            </p>
            <button type="button" className="rounded-lg border border-stroke px-4 py-2.5 text-sm font-medium text-black hover:border-primary hover:text-primary dark:border-strokedark dark:text-white" disabled={busy} onClick={() => generate(true)}>
              Reset chat key &amp; start fresh
            </button>
          </div>
        )}
      </form>}
  </section>
}
