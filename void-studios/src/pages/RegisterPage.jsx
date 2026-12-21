import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../context/StoreContext'
import { api } from '../lib/api'
import { useSeo } from '../lib/seo'

export default function RegisterPage() {
  useSeo({
    title: 'Create Account',
    description: 'Create a PWIET account — first access to limited drops, order tracking and a saved wishlist.',
    path: '/register',
  })
  const { register, toast } = useStore()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', terms: false })
  const [error, setError] = useState('')
  const [pendingEmail, setPendingEmail] = useState(null) // set after signup → activation notice
  const [mailFailed, setMailFailed] = useState(false)

  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) return setError('Enter your name.')
    if (!/^\S+@\S+\.\S+$/.test(form.email)) return setError('Enter a valid email address.')
    if (form.password.length < 8) return setError('Password must be at least 8 characters.')
    if (form.password !== form.confirm) return setError('Passwords don’t match.')
    if (!form.terms) return setError('Please accept the terms to continue.')
    setBusy(true)
    setError('')
    try {
      const res = await register(form.name.trim(), form.email, form.password)
      // Account exists but is locked until the emailed activation link is
      // used — show the activation notice instead of logging straight in.
      setPendingEmail(form.email)
      setMailFailed(res?.emailSent === false)
      toast(
        res?.emailSent === false
          ? 'Account created — activation email could not be sent'
          : 'Account created — check your email to activate it',
      )
    } catch (err) {
      setError(err.message || 'Could not create your account.')
    } finally {
      setBusy(false)
    }
  }

  const field = (id, label, type, extra = {}) => (
    <div>
      <label htmlFor={id} className="ak-label">{label}</label>
      <input
        id={id}
        type={type}
        className="ak-input"
        value={form[extra.key]}
        onChange={(e) => setForm({ ...form, [extra.key]: e.target.value })}
        {...extra.props}
      />
    </div>
  )

  return (
    <div className="bg-bg-primary">
      <div className="ak-shell flex justify-center py-16 sm:py-20">
        <div className="w-full max-w-md border border-line-soft bg-bg-primary p-8 sm:p-10">
          <h1 className="ak-section-title text-center">{pendingEmail ? 'Check Your Email' : 'Create Account'}</h1>
          <p className="mt-2 text-center text-[11px] uppercase tracking-[0.2em] text-ink-soft">
            {pendingEmail ? 'One click to activate' : 'First access to limited drops'}
          </p>

          {pendingEmail ? (
            <div className="mt-8 space-y-4 text-center">
              {mailFailed ? (
                <p className="text-[13px] leading-relaxed text-accent">
                  Your account was created, but we could not send the activation email to{' '}
                  <strong>{pendingEmail}</strong>. You cannot log in until the email is sent.
                  Try resending in a few minutes, or contact us on WhatsApp.
                </p>
              ) : (
                <p className="text-[13px] leading-relaxed">
                  We sent an activation link to <strong>{pendingEmail}</strong>.
                  Open it to activate your account — the link is valid for{' '}
                  <strong>24 hours</strong>.
                </p>
              )}
              <p className="text-[12px] text-ink-soft">
                Didn&apos;t get it? Check spam, or{' '}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const data = await api.resendVerification(pendingEmail)
                      if (data?.delivered === false) {
                        setMailFailed(true)
                        toast('Could not send the email — try again in a few minutes')
                      } else {
                        setMailFailed(false)
                        toast('Activation link sent again')
                      }
                    } catch {
                      toast('Could not resend — try again in a minute')
                    }
                  }}
                  className="font-semibold text-ink underline underline-offset-4"
                >
                  resend it
                </button>
              </p>
              <button type="button" onClick={() => navigate('/login')} className="ak-btn-outline w-full">
                Go to Log In
              </button>
            </div>
          ) : (
          <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
            {field('reg-name', 'Name', 'text', { key: 'name', props: { autoComplete: 'name', placeholder: 'Your name' } })}
            {field('reg-email', 'Email', 'email', { key: 'email', props: { autoComplete: 'email', placeholder: 'you@example.com' } })}
            {field('reg-password', 'Password', 'password', { key: 'password', props: { autoComplete: 'new-password', placeholder: '6+ characters' } })}
            {field('reg-confirm', 'Confirm Password', 'password', { key: 'confirm', props: { autoComplete: 'new-password', placeholder: 'Repeat password' } })}

            <label className="flex items-start gap-3 text-[12px] text-ink-soft">
              <input
                type="checkbox"
                checked={form.terms}
                onChange={(e) => setForm({ ...form, terms: e.target.checked })}
                className="mt-0.5 h-4 w-4 shrink-0 accent-ink"
              />
              <span>
                I agree to the{' '}
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline underline-offset-4">
                  Terms of Service
                </a>{' '}
                and{' '}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline underline-offset-4">
                  Privacy Policy
                </a>.
              </span>
            </label>

            {error && <p className="text-[12px] font-medium text-accent">{error}</p>}

            <button type="submit" disabled={busy} className="ak-btn-dark w-full disabled:opacity-50">
              {busy ? 'Creating account…' : 'Create Account'}
            </button>
          </form>
          )}

          <p className="mt-6 text-center text-[12px] text-ink-soft">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-ink underline underline-offset-4">
              Log in
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
