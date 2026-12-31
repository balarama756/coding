import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import api from '../utils/axios'
import { localIdentity, saveStoredKeys, slot } from '../utils/e2ee'
import { prepareBackup, unlockBackup } from '../utils/keyBackup'

const button = 'rounded-lg bg-primary px-5 py-3 font-medium text-white disabled:opacity-50'
const field = 'mt-2 block w-full rounded-lg border border-stroke bg-transparent p-3 dark:border-strokedark'

export default function ChatRecovery() {
  const id = useSelector(state => state.auth.user?._id)
  const [state, setState] = useState(null)
  const [draft, setDraft] = useState(null)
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
    setError('')
    setBusy(true)
    try {
      if (!state.backup && !draft) {
        setDraft(await prepareBackup(id))
        return
      }
      const code = form.get('code').trim()
      if (draft && draft.code !== code) return setError('Enter the exact code you saved.')
      const source = draft || state
      const identity = await unlockBackup(id, source, code)
      await saveStoredKeys(slot(id, source.publicKey), identity)
      if (draft) {
        await api.post('/user/key-backup', {
          publicKey: draft.publicKey, previous: state.publicKey,
          backup: draft.backup, password: form.get('password'),
        })
      }
      window.location.assign('/dashboard')
    } catch (err) {
      setError(err.response?.data?.message || (err.status || err.message?.startsWith('Check your') ? err.message :
        'Could not link this device. Check the recovery code, connection and browser storage.'))
    } finally { setBusy(false) }
  }

  return <section className="max-w-xl space-y-4 break-words">
    <h2 className="text-xl font-semibold text-black dark:text-white">Chat recovery</h2>
    {error && <p role="alert" className="text-red">{error}</p>}
    {!state ? <p>Checking this browser…</p> : !state.publicKey ? <p>Reload after your chat key is registered.</p> :
      state.backup && state.linked ? <p>This browser is linked. On another device, sign in and enter your saved recovery code under Profile → Chat recovery. Keep the code private.</p> :
      <form onSubmit={submit} className="space-y-5">
        {!state.backup && <>
          <p>Set up an encrypted backup for future direct messages. This replaces your current chat key. Other browsers will need the recovery code.</p>
          <p>Older messages still need the original browser. Keep its site data. A password reset cannot restore your chat key.</p>
          {!state.linked && <p className="font-semibold">This browser lacks the original key. Use the original browser for setup if available.</p>}
          {draft && <>
            <p>Save this code in a password manager. It appears only once. Anyone with the code and your backup can read your encrypted texts.</p>
            <code className="block select-all break-all rounded-lg bg-gray-2 p-4 dark:bg-boxdark-2">{draft.code}</code>
            <div className="flex flex-wrap gap-3">
              <button type="button" className={button} onClick={copyCode} aria-live="polite">
                {copied ? 'Copied' : 'Copy code'}
              </button>
              <button type="button" className="px-2 py-3 text-primary" disabled={busy} onClick={async () => {
                setBusy(true)
                try {
                  setDraft(await prepareBackup(id))
                  setCopied(false)
                  setError('')
                } catch { setError('Unable to generate a new code. Try again.') }
                finally { setBusy(false) }
              }}>Generate new code</button>
            </div>
            <label className="block">Current account password
              <input className={field} name="password" type="password" autoComplete="current-password" required />
            </label>
          </>}
        </>}
        {(draft || state.backup) && <label className="block">{draft ? 'Confirm your saved code' : 'Enter your recovery code from the original device'}
          <input className={field} key={draft?.publicKey || "restore"} name="code" type="password" autoCapitalize="none" spellCheck={false} autoComplete="off" required />
        </label>}
        <button className={button} disabled={busy}>{busy ? 'Please wait…' : draft ? 'Activate new chat key' : state.backup ? 'Link this browser' : 'Generate recovery code'}</button>
      </form>}
  </section>
}
