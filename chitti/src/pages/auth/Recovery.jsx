import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Lock, EnvelopeSimple } from '@phosphor-icons/react'
import api from '../../utils/axios'

const field = 'mt-2 block w-full rounded-lg border border-stroke bg-transparent p-4 text-black focus:border-primary dark:border-strokedark dark:text-white'

export default function Recovery({ reset = false }) {
  const [token] = useState(() => window.location.hash.slice(1))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const invalid = reset && !/^[a-f0-9]{64}$/.test(token)
  useEffect(() => {
    if (reset) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [reset])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const password = form.get('password')
    if (reset && ([...password].length < 15 || new TextEncoder().encode(password).length > 72))
      return setError('Use at least 15 characters and at most 72 UTF-8 bytes.')
    if (reset && password !== form.get('confirm')) return setError('Passwords do not match.')
    setBusy(true)
    setError('')
    try {
      const response = reset
        ? await api.post('/auth/reset-password', { token, password })
        : await api.post('/auth/forgot-password', { email: form.get('email').trim() })
      setSuccess(response.data.message)
    } catch (err) {
      setError(err.message || 'Unable to reach Chati. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-white p-6 dark:bg-boxdark">
      <section className="w-full max-w-md">
        <div className="mb-5 inline-flex rounded-full bg-primary p-4 text-white">
          {reset ? <Lock size={28} /> : <EnvelopeSimple size={28} />}
        </div>
        <h1 className="mb-3 text-2xl font-bold text-black dark:text-white">
          {success ? (reset ? 'Password updated' : 'Check your email') : (reset ? 'Choose a new password' : 'Forgot your password?')}
        </h1>
        {success ? <p role="status">{success}</p> : invalid ? (
          <p role="alert">Open the full link in your email or request a new one.</p>
        ) : (
          <form className="space-y-5" onSubmit={submit}>
            {reset ? <>
              <p>Use at least 15 characters and no more than 72 UTF-8 bytes.</p>
              <label className="block">New password
                <input className={field} name="password" type="password" autoComplete="new-password" required />
              </label>
              <label className="block">Confirm new password
                <input className={field} name="confirm" type="password" autoComplete="new-password" required />
              </label>
            </> : <>
              <p>Enter your Chati account email. Your reset link will expire in 15 minutes.</p>
              <label className="block">Email
                <input className={field} name="email" type="email" autoComplete="email" required />
              </label>
            </>}
            {error && <p role="alert" className="text-red">{error}</p>}
            <button className="w-full rounded-lg bg-primary p-4 text-white disabled:opacity-60" disabled={busy}>
              {busy ? 'Please wait...' : reset ? 'Reset password' : 'Send reset link'}
            </button>
          </form>
        )}
        {reset && !success && <Link className="mt-5 block text-primary" to="/auth/forgot-password">Request a new link</Link>}
        <Link className="mt-6 block text-primary hover:underline" to="/auth/login">Back to sign in</Link>
      </section>
    </main>
  )
}
