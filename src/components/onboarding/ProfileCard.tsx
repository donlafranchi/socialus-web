// The one inline sign-up card (guideline.onboarding-in-the-chat-window, proposed 2026-12-09): after
// the texted code, display name, zip and the 18+ box beside the Terms, in the chat window. No legal
// name, no email, no password, no separate page. The zip decides the market (F103); nobody picks one.
// All copy is a placeholder ([public-is-draft]) except the signup line, Don's words (F081.5).
'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { completeOnboardingAction, type SaveProfileInput, type SaveProfileResult } from '@/app/onboarding/actions'
import { COPY } from '@/lib/copy'
import { validateSignupProfile, type SignupProfileField } from '@/lib/signup/profile'

export function ProfileCard({
  initialDisplayName = '',
  save = completeOnboardingAction,
  onDone,
}: {
  initialDisplayName?: string
  save?: (input: SaveProfileInput) => Promise<SaveProfileResult>
  onDone: (result: Extract<SaveProfileResult, { ok: true }>) => void
}) {
  const [displayName, setDisplayName] = useState(initialDisplayName)
  const [zip, setZip] = useState('')
  const [adult, setAdult] = useState(false)
  const [error, setError] = useState<{ field: SignupProfileField; message: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    const checked = validateSignupProfile({ displayName, zip, adultConfirmed: adult })
    if (!checked.ok) {
      setError({ field: checked.field, message: checked.message })
      return
    }
    setError(null)
    setBusy(true)
    try {
      const res = await save(checked.value)
      if (!res.ok) {
        setError({ field: res.field, message: res.message })
        return
      }
      onDone(res)
    } catch (err) {
      setError({ field: 'displayName', message: err instanceof Error ? err.message : 'Something went wrong. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  const bad = (f: SignupProfileField) => (error?.field === f ? true : undefined)
  return (
    <form data-testid="onboarding-form" onSubmit={submit} noValidate className="space-y-3">
      <p data-testid="signup-line" className="text-body-sm text-[var(--color-fg-muted)]">
        {COPY.signupLine}
      </p>
      <div>
        <label htmlFor="onboarding-name" className="text-body-sm text-[var(--color-fg)]">
          Display name
        </label>
        <input
          id="onboarding-name"
          data-testid="onboarding-name"
          className="input"
          maxLength={60}
          autoComplete="nickname"
          aria-invalid={bad('displayName')}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <p className="mt-1 text-caption text-[var(--color-fg-muted)]">This is the name your neighbors will see.</p>
      </div>
      <div>
        <label htmlFor="onboarding-zip" className="text-body-sm text-[var(--color-fg)]">
          Zip code
        </label>
        <input
          id="onboarding-zip"
          data-testid="onboarding-zip"
          className="input"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={5}
          aria-invalid={bad('zip')}
          value={zip}
          onChange={(e) => setZip(e.target.value)}
        />
        <p className="mt-1 text-caption text-[var(--color-fg-muted)]">Your zip finds your town. It is never shown to anyone.</p>
      </div>
      <label data-testid="onboarding-adult-label" className="flex min-h-11 items-start gap-3 text-body-sm text-[var(--color-fg)]">
        <input
          type="checkbox"
          data-testid="onboarding-adult"
          className="mt-1 h-5 w-5 shrink-0"
          aria-invalid={bad('adultConfirmed')}
          checked={adult}
          onChange={(e) => setAdult(e.target.checked)}
        />
        <span>
          I’m 18 or older and agree to the{' '}
          <Link href="/terms" className="underline" target="_blank">
            Terms
          </Link>
        </span>
      </label>
      {error && (
        <p data-testid="onboarding-error" role="alert" className="text-body-sm text-[var(--color-danger,#b00)]">
          {error.message}
        </p>
      )}
      <button
        type="submit"
        data-testid="onboarding-continue"
        disabled={busy}
        className="btn-primary inline-flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-75"
      >
        {busy && <Loader2 data-testid="onboarding-spinner" className="h-4 w-4 animate-spin" />}
        Continue
      </button>
    </form>
  )
}
