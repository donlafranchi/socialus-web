'use client'

// F081 — a member is verified as a person by a text-message code to their
// phone, at signup (Don, 2026-10-01). The phone goes on the login only
// (auth.users), which no member or visitor can read.
//
// The texted code is now the sign-in itself (rule.sign-in-phone-and-code-only,
// proposed 2026-12-09), shown inline in the chat window: 'sign-in' signs a
// visitor in by phone; 'add-phone' is for a login made before that (an email
// one), which adds and confirms a phone on the account it already has.

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { normalizeUsPhone } from '@/lib/auth/phone'
import { checkPhoneAction } from '@/app/onboarding/actions'
import { COPY } from '@/lib/copy'

type Result = { ok: true } | { ok: false; message?: string; reason?: 'voip' }

export interface PhoneAuth {
  sendCode: (phone: string) => Promise<Result>
  verifyCode: (phone: string, code: string) => Promise<Result>
}

/** A visitor signs in (or up: one door) with a phone and the code texted to it. */
export const phoneSignIn: PhoneAuth = {
  async sendCode(phone) {
    // F081.9: a VoIP number is refused before any code goes out.
    const checked = await checkPhoneAction(phone)
    if (!checked.ok) return checked
    const { error } = await createClient().auth.signInWithOtp({ phone, options: { shouldCreateUser: true } })
    return error ? { ok: false, message: error.message } : { ok: true }
  },
  async verifyCode(phone, token) {
    const { error } = await createClient().auth.verifyOtp({ phone, token, type: 'sms' })
    return error ? { ok: false, message: error.message } : { ok: true }
  },
}

/** A login made before phone sign-in adds a phone to the account it already has. */
export const phoneAdd: PhoneAuth = {
  async sendCode(phone) {
    // Not the server action: the phone gate refuses this login's writes until the phone is in.
    const res = await fetch('/api/phone-check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone }) })
    const checked = (await res.json().catch(() => ({ ok: true }))) as { ok: true } | { ok: false; reason: 'voip' }
    if (!checked.ok) return checked
    const { error } = await createClient().auth.updateUser({ phone })
    return error ? { ok: false, message: error.message } : { ok: true }
  },
  async verifyCode(phone, token) {
    const { error } = await createClient().auth.verifyOtp({ phone, token, type: 'phone_change' })
    return error ? { ok: false, message: error.message } : { ok: true }
  },
}

export function PhoneVerifyStep({
  auth = phoneSignIn,
  onVerified,
  title = COPY.phoneTitle,
  why = COPY.phoneWhy,
}: {
  auth?: PhoneAuth
  onVerified: () => void
  title?: string
  why?: string
}) {
  const [raw, setRaw] = useState('')
  const [phone, setPhone] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    const normalized = normalizeUsPhone(raw)
    if (!normalized) {
      setError(COPY.phoneInvalid)
      return
    }
    setError(null)
    setBusy(true)
    const res = await auth.sendCode(normalized)
    setBusy(false)
    if (!res.ok) {
      setError(res.reason === 'voip' ? COPY.phoneVoip : COPY.phoneSendFailed)
      return
    }
    setPhone(normalized)
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !phone) return
    setError(null)
    setBusy(true)
    const res = await auth.verifyCode(phone, code.trim())
    setBusy(false)
    if (!res.ok) {
      setError(COPY.phoneCodeWrong)
      return
    }
    onVerified()
  }

  const errorLine = error && (
    <p role="alert" data-testid="phone-error" className="text-body-sm text-[var(--color-danger,#b00)]">
      {error}
    </p>
  )

  return (
    <div data-testid="phone-step">
      {phone === null ? (
        <form data-testid="phone-form" onSubmit={send} className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-title-2 text-[var(--color-fg)]">{title}</h2>
            <p className="text-body-sm text-[var(--color-fg-muted)]">{why}</p>
          </div>
          <div className="space-y-2">
            <label htmlFor="phone-number" className="text-sm font-medium">
              Phone number
            </label>
            <input
              id="phone-number"
              data-testid="phone-number"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              className="input"
              placeholder="(916) 555-0134"
              autoFocus
              value={raw}
              onChange={(e) => {
                setRaw(e.target.value)
                setError(null)
              }}
            />
            {errorLine}
          </div>
          <button
            type="submit"
            disabled={busy}
            className="btn-primary inline-flex w-full items-center justify-center gap-2 disabled:opacity-75"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Text me a code
          </button>
        </form>
      ) : (
        <form data-testid="code-form" onSubmit={verify} className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-title-2 text-[var(--color-fg)]">{COPY.phoneCodeTitle}</h2>
            <p className="text-body-sm text-[var(--color-fg-muted)]">{COPY.phoneCodeSent}</p>
          </div>
          <div className="space-y-2">
            <label htmlFor="phone-code" className="text-sm font-medium">
              Code
            </label>
            <input
              id="phone-code"
              data-testid="phone-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="input tracking-widest"
              autoFocus
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, ''))
                setError(null)
              }}
            />
            {errorLine}
          </div>
          <button
            type="submit"
            disabled={busy || code.length < 6}
            className="btn-primary inline-flex w-full items-center justify-center gap-2 disabled:opacity-75"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Verify
          </button>
          <button
            type="button"
            onClick={() => {
              setPhone(null)
              setCode('')
              setError(null)
            }}
            className="press inline-flex min-h-11 w-full items-center justify-center text-sm text-[var(--color-fg-muted)] underline"
          >
            Use a different number
          </button>
        </form>
      )}
    </div>
  )
}
