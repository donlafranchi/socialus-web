// F081 criteria 1 and 5 across every step of the live sign-up, in order, as it now runs in the chat window
// (guideline.onboarding-in-the-chat-window, proposed 2026-12-09): the zip first (the PM, 2026-12-09), then in an
// open town the phone, the texted 6-digit code, the one inline card, and the window after it. The password screen at /auth/password is
// builder accounts only and is not walked here.

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { COPY } from '@/lib/copy'
import { ChatFrontDoor, type FrontDoorViewer, type FrontDoorDeps } from './ChatFrontDoor'
import type { SaveProfileResult } from '@/app/onboarding/actions'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/app/onboarding/actions', () => ({ completeOnboardingAction: vi.fn(), checkPhoneAction: vi.fn(), introPagesAction: vi.fn(async () => []), markWelcomedAction: vi.fn(), checkSignupZipAction: vi.fn(), joinWaitlistByPhoneAction: vi.fn() }))
vi.mock('@/app/_actions/metro-waitlist-actions', () => ({ joinMetroWaitlistAction: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const OPEN = { ok: true as const, metro: { name: 'Sacramento' }, waiting: null }
const WAITING = { ok: true as const, metro: null, waiting: { metroId: 'm-yuba', name: 'Yuba County, CA', town: null } }
type Done = typeof OPEN | typeof WAITING

/** The inputs a person can type into or tick, by what they are. */
function fields(root: HTMLElement) {
  return [...root.querySelectorAll('main input, main select, main textarea')].filter((el) => !(el as HTMLInputElement).readOnly).map((el) => {
    const i = el as HTMLInputElement
    return i.type === 'checkbox' || i.type === 'radio' ? `${i.type}` : i.id || i.name || i.type
  })
}

/** What the page renders after the card: the server reads the member again and picks the window. */
const after = (res: Done): FrontDoorViewer =>
  res.metro ? { kind: 'member-open', town: res.metro.name } : { kind: 'member-closed', market: { id: res.waiting!.metroId, name: res.waiting!.name }, standing: null }

async function walk(res: Done) {
  const seen: { name: string; fields: string[]; text: string }[] = []
  const phoneAuth = { sendCode: vi.fn(async () => ({ ok: true as const })), verifyCode: vi.fn(async () => ({ ok: true as const })) }
  const saveProfile = vi.fn(async (): Promise<SaveProfileResult> => res)
  let refreshed = 0
  const checkZip = vi.fn(async () => ({ ok: true as const, open: true as const, name: 'Sacramento' }))
  const deps: FrontDoorDeps = { phoneAuth, saveProfile, checkZip, refresh: () => void refreshed++, navigate: vi.fn() }
  sessionStorage.clear()
  const prompts = [{ label: 'Live music tonight', q: 'live music' }]

  const view = render(<ChatFrontDoor viewer={{ kind: 'visitor' }} visitorPrompts={prompts} startWithSignUp deps={deps} />)
  const snap = (name: string) => seen.push({ name, fields: fields(view.container), text: view.container.querySelector('main')?.textContent ?? '' })
  snap('zip')
  fireEvent.change(screen.getByTestId('signup-zip'), { target: { value: '95819' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  await screen.findByTestId('phone-form')
  snap('phone')
  fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '(916) 555-0134' } })
  fireEvent.click(screen.getByRole('button', { name: /text me a code/i }))
  await screen.findByTestId('code-form')
  expect(phoneAuth.sendCode).toHaveBeenCalledWith('+19165550134')
  snap('code')
  fireEvent.change(screen.getByLabelText(/^code$/i), { target: { value: '123456' } })
  fireEvent.click(screen.getByRole('button', { name: /verify/i }))
  await waitFor(() => expect(refreshed).toBe(1))
  cleanup()

  const card = render(<ChatFrontDoor viewer={{ kind: 'needs-profile', displayName: '' }} visitorPrompts={prompts} deps={deps} />)
  seen.push({ name: 'profile', fields: fields(card.container), text: card.container.querySelector('main')?.textContent ?? '' })
  const label = screen.getByTestId('onboarding-adult-label')
  const boxStartedUnticked = !(screen.getByTestId('onboarding-adult') as HTMLInputElement).checked
  await screen.findByTestId('onboarding-zip-known')
  fireEvent.change(screen.getByTestId('onboarding-name'), { target: { value: 'Maya' } })
  fireEvent.click(screen.getByTestId('onboarding-adult'))
  fireEvent.click(screen.getByTestId('onboarding-continue'))
  await waitFor(() => expect(refreshed).toBe(2))
  const labelText = label.textContent
  const termsHref = within(label).getByRole('link', { name: 'Terms' }).getAttribute('href')
  cleanup()

  const window = render(<ChatFrontDoor viewer={after(res)} visitorPrompts={prompts} deps={deps} />)
  seen.push({ name: res.metro ? 'open' : 'waiting', fields: fields(window.container).filter((f) => f !== 'radio'), text: window.container.querySelector('main')?.textContent ?? '' })
  cleanup()
  return { seen, saveProfile, labelText, termsHref, boxStartedUnticked }
}

describe('F081.1 — sign-up is the zip, then in an open town a phone, its texted code, and one card: display name and the 18+ box', () => {
  // [guards F081.1 partial: the texted code is sent and checked by Supabase's phone provider (Twilio), switched on in its dashboard outside the repo]
  it('asks the zip, then the phone, then its texted code, then display name with an unticked 18+ box beside the Terms; asks nothing else', async () => {
    const { seen, saveProfile, labelText, termsHref, boxStartedUnticked } = await walk(OPEN)
    expect(seen.map((s) => [s.name, s.fields])).toEqual([
      ['zip', ['signup-zip']],
      ['phone', ['phone-number']],
      ['code', ['phone-code']],
      ['profile', ['onboarding-name', 'checkbox']],
      ['open', []],
    ])
    expect(boxStartedUnticked).toBe(true)
    expect(labelText?.replace(/’/g, "'").replace(/\s+/g, ' ').trim()).toBe("I'm 18 or older and agree to the Terms")
    expect(termsHref).toBe('/terms')
    expect(saveProfile).toHaveBeenCalledWith({ displayName: 'Maya', zip: '95819', adultConfirmed: true })
  })

  it('asks no email, no password and no legal name anywhere on the way', async () => {
    const { seen } = await walk(OPEN)
    for (const s of seen) {
      expect(s.fields.join(' ')).not.toMatch(/email|password|legal/i)
      expect(s.text).not.toMatch(/legal name|password|email/i)
    }
  })
})

// The family of lines F081.5 forbids: anything promising not to sell member information.
const NEVER_SELL = /\b(never|not|don['’]?t|do not|won['’]?t|will not)\s+(ever\s+)?(sell|share|rent|trade)\b|\bsell(ing)?\s+(your|member|personal)\b/i

describe('F081.5 — the sign-up card says what the app is for, and nothing about not selling member information', () => {
  // [guards F081.5]
  it('the line is on the card, word for word, and no step of the live path carries a never-sell line', async () => {
    const open = await walk(OPEN)
    const waiting = await walk(WAITING)
    const steps = [...open.seen, ...waiting.seen]
    expect(steps.filter((s) => s.text.includes(COPY.signupLine)).map((s) => s.name)).toEqual(['profile', 'profile'])
    expect(steps.filter((s) => NEVER_SELL.test(s.text)).map((s) => s.name)).toEqual([])
    expect(NEVER_SELL.test(COPY.signupLine)).toBe(false)
  })

  it('the pattern sees a never-sell line', () => {
    for (const line of ['We never sell your information.', 'We don’t sell your data', 'We do not share member data', 'Selling your data is not our model'])
      expect(NEVER_SELL.test(line)).toBe(true)
  })
})
