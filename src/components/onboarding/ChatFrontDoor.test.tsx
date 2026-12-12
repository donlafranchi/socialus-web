// The chat window front door (guideline.onboarding-in-the-chat-window, proposed 2026-12-09): steps 1–4 and 6.
// Sign-up (step 5) is walked in signup-screens.test.tsx.

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ChatFrontDoor, type FrontDoorDeps } from './ChatFrontDoor'
import { FORK_LINE, INTRO_PROMPTS, VISITOR_PROMPT_POOL, visitorPrompts, searchHref } from '@/lib/onboarding/front-door'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/app/onboarding/actions', () => ({ completeOnboardingAction: vi.fn(), checkPhoneAction: vi.fn(), introPagesAction: vi.fn(async () => []), markWelcomedAction: vi.fn(), checkSignupZipAction: vi.fn(), joinWaitlistByPhoneAction: vi.fn() }))
vi.mock('@/app/_actions/metro-waitlist-actions', () => ({ joinMetroWaitlistAction: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const PROMPTS = VISITOR_PROMPT_POOL.slice(0, 3)
const input = () => screen.getByTestId('chat-input') as HTMLInputElement

function visitor(deps: FrontDoorDeps = {}) {
  return render(<ChatFrontDoor viewer={{ kind: 'visitor' }} visitorPrompts={PROMPTS} deps={{ navigate: vi.fn(), loadPages: vi.fn(async () => []), ...deps }} />)
}

describe('step 1 — everyone opens on the chat bar with the intro prompts, typing not on yet', () => {
  it('shows the four intro prompts and a bar that cannot be typed in', () => {
    visitor()
    for (const p of INTRO_PROMPTS) expect(screen.getByRole('button', { name: p.prompt })).toBeInTheDocument()
    expect(input()).toBeDisabled()
    expect(screen.queryByTestId('fork')).toBeNull()
  })

  it('has no map', () => {
    const { container } = visitor()
    expect(container.querySelector('.mapboxgl-map, [data-testid*="map"]')).toBeNull()
  })
})

describe('step 2 — a tap answers in fixed words, with at most one widget', () => {
  it('"What is SocialUs?" answers in words alone, and its chip goes', () => {
    visitor()
    fireEvent.click(screen.getByRole('button', { name: 'What is SocialUs?' }))
    expect(screen.getByText(INTRO_PROMPTS[0]!.answer)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'What is SocialUs?' })).toBeNull()
    expect(screen.queryByTestId('intro-search')).toBeNull()
  })

  it('"How do I use it?" shows a search box, and a search goes to Explore', () => {
    const navigate = vi.fn()
    visitor({ navigate })
    fireEvent.click(screen.getByRole('button', { name: 'How do I use it?' }))
    fireEvent.change(screen.getByTestId('intro-search'), { target: { value: 'pottery class' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(navigate).toHaveBeenCalledWith('/explore?q=pottery%20class')
  })

  it('"Who’s it for?" loads three Page cards, and says so plainly when there are none', async () => {
    const loadPages = vi.fn(async () => [])
    visitor({ loadPages })
    fireEvent.click(screen.getByRole('button', { name: 'Who’s it for?' }))
    await waitFor(() => expect(loadPages).toHaveBeenCalledOnce())
    expect(await screen.findByText(/once your town opens/)).toBeInTheDocument()
  })
})

describe('step 3 — the fork', () => {
  it('appears after the first answer: Sign up, or Keep looking', () => {
    visitor()
    fireEvent.click(screen.getByRole('button', { name: 'Who’s on here?' }))
    const fork = screen.getByTestId('fork')
    expect(within(fork).getByText(FORK_LINE)).toBeInTheDocument()
    expect(within(fork).getByRole('button', { name: 'Sign up' })).toBeInTheDocument()
    expect(within(fork).getByRole('button', { name: 'Keep looking' })).toBeInTheDocument()
  })

  it('Sign up asks the zip first, in the same window', () => {
    visitor()
    fireEvent.click(screen.getByRole('button', { name: 'What is SocialUs?' }))
    fireEvent.click(screen.getByTestId('fork-sign-up'))
    expect(screen.getByTestId('signup-zip')).toBeInTheDocument()
    expect(screen.queryByLabelText(/phone number/i)).toBeNull()
  })

  it('a "sign in first" link opens on the zip, with a way straight to the phone for a member', () => {
    render(<ChatFrontDoor viewer={{ kind: 'visitor' }} visitorPrompts={PROMPTS} startWithSignUp />)
    expect(screen.getByTestId('signup-zip')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /already a member/i }))
    expect(screen.getByLabelText(/phone number/i)).toBeInTheDocument()
  })
})

describe('step 5 — the zip decides: an open town signs up, any other waits by phone (the PM, 2026-12-09)', () => {
  const zipTo = (zip: string) => {
    fireEvent.change(screen.getByTestId('signup-zip'), { target: { value: zip } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  }

  it('an open town goes on to the phone and its code, carrying the zip', async () => {
    sessionStorage.clear()
    const checkZip = vi.fn(async () => ({ ok: true as const, open: true as const, name: 'Sacramento' }))
    render(<ChatFrontDoor viewer={{ kind: 'visitor' }} visitorPrompts={PROMPTS} startWithSignUp deps={{ checkZip }} />)
    zipTo('95819')
    expect(await screen.findByLabelText(/phone number/i)).toBeInTheDocument()
    expect(checkZip).toHaveBeenCalledWith('95819')
    expect(sessionStorage.getItem('su_signup_zip')).toBe('95819')
  })

  it('any other town asks if they visit Sacramento often; a no offers the waitlist by phone: no account, no code sent', async () => {
    const phoneAuth = { sendCode: vi.fn(), verifyCode: vi.fn() }
    const waitByPhone = vi.fn(async () => ({ ok: true as const, name: 'Yuba County, CA' }))
    const checkZip = vi.fn(async () => ({ ok: true as const, open: false as const, name: 'Yuba County, CA' }))
    render(<ChatFrontDoor viewer={{ kind: 'visitor' }} visitorPrompts={PROMPTS} startWithSignUp deps={{ checkZip, waitByPhone, phoneAuth }} />)
    zipTo('95901')
    expect(await screen.findByTestId('waitlist-market')).toHaveTextContent('Yuba County, CA')
    expect(screen.getByText(/find yourself in Sacramento often/)).toBeInTheDocument()
    expect(screen.getByTestId('makers-note')).toHaveTextContent(/signing up now brings us to you sooner/)
    expect(screen.queryByTestId('wait-phone')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'No' }))
    expect(screen.queryByLabelText(/phone number/i)).toBeNull()
    fireEvent.change(screen.getByTestId('wait-phone'), { target: { value: '(530) 555-0134' } })
    fireEvent.click(screen.getByRole('radio', { name: /find and support/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Add me to the waitlist' }))
    expect(await screen.findByTestId('waited')).toHaveTextContent('Yuba County, CA')
    expect(waitByPhone).toHaveBeenCalledWith({ zip: '95901', phone: '(530) 555-0134', role: 'patron' })
    expect(phoneAuth.sendCode).not.toHaveBeenCalled()
    expect(input()).toBeEnabled()
  })

  it('a yes to visiting Sacramento signs up with the phone and keeps their own zip (the PM, 2026-12-10)', async () => {
    const waitByPhone = vi.fn()
    const checkZip = vi.fn(async () => ({ ok: true as const, open: false as const, name: 'Yuba County, CA' }))
    render(<ChatFrontDoor viewer={{ kind: 'visitor' }} visitorPrompts={PROMPTS} startWithSignUp deps={{ checkZip, waitByPhone }} />)
    zipTo('95901')
    await screen.findByTestId('wait-by-phone')
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    fireEvent.click(screen.getByTestId('visits-sign-up'))
    expect(await screen.findByLabelText(/phone number/i)).toBeInTheDocument()
    expect(sessionStorage.getItem('su_signup_zip')).toBe('95901')
    expect(waitByPhone).not.toHaveBeenCalled()
  })

  it('nothing is pre-picked on the waitlist: neither side is ticked', async () => {
    const checkZip = vi.fn(async () => ({ ok: true as const, open: false as const, name: 'Yuba County, CA' }))
    render(<ChatFrontDoor viewer={{ kind: 'visitor' }} visitorPrompts={PROMPTS} startWithSignUp deps={{ checkZip }} />)
    zipTo('95901')
    await screen.findByTestId('wait-by-phone')
    for (const r of screen.getAllByRole('radio')) expect(r).not.toBeChecked()
  })

  it('an unknown zip says so and stays on the zip', async () => {
    const checkZip = vi.fn(async () => ({ ok: false as const, message: "We don't recognize that zip, try again." }))
    render(<ChatFrontDoor viewer={{ kind: 'visitor' }} visitorPrompts={PROMPTS} startWithSignUp deps={{ checkZip }} />)
    zipTo('00000')
    expect(await screen.findByTestId('zip-error')).toHaveTextContent("We don't recognize that zip")
    expect(screen.getByTestId('signup-zip')).toBeInTheDocument()
  })
})

describe('step 4 — keep looking: searches, never chat', () => {
  it('turns the bar on as a search, and visitor prompts are links to Explore', () => {
    const navigate = vi.fn()
    visitor({ navigate })
    fireEvent.click(screen.getByRole('button', { name: 'What is SocialUs?' }))
    fireEvent.click(screen.getByTestId('fork-keep-looking'))
    expect(input()).toBeEnabled()
    fireEvent.change(input(), { target: { value: 'tamales' } })
    fireEvent.submit(screen.getByTestId('chat-bar'))
    expect(navigate).toHaveBeenCalledWith('/explore?q=tamales')
    const links = screen.getAllByTestId('visitor-prompt')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(PROMPTS.map((p) => searchHref(p.q)))
    expect(screen.getByTestId('fork-sign-up')).toBeInTheDocument()
  })
})

describe('step 6 — back at the bar', () => {
  it('an open town: chat is on, and the window names the town', () => {
    render(<ChatFrontDoor viewer={{ kind: 'member-open', town: 'Sacramento' }} visitorPrompts={PROMPTS} />)
    expect(screen.getByTestId('member-open')).toHaveTextContent('You’re in Sacramento')
    expect(input()).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'What is SocialUs?' })).toBeNull()
  })

  it('a closed town: how close it is, the waitlist, and search still works', () => {
    render(
      <ChatFrontDoor
        viewer={{ kind: 'member-closed', market: { id: 'm-yuba', name: 'Yuba County, CA' }, standing: { combined: 120, target: 300 } }}
        visitorPrompts={PROMPTS}
        deps={{ onJoinWaitlist: vi.fn() }}
      />,
    )
    expect(screen.getByTestId('waitlist-market')).toHaveTextContent('Yuba County, CA')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '120')
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(0)
    expect(input()).toBeEnabled()
    expect(screen.getAllByTestId('visitor-prompt').length).toBe(PROMPTS.length)
  })

  it('a closed town with no count yet shows no number rather than a confident zero', () => {
    render(<ChatFrontDoor viewer={{ kind: 'member-closed', market: { id: 'm', name: 'Yuba County, CA' }, standing: null }} visitorPrompts={PROMPTS} deps={{ onJoinWaitlist: vi.fn() }} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})

describe('visitor prompts', () => {
  it('about six show at once, from the pool, turning over by the day', () => {
    const today = visitorPrompts(new Date('2026-12-09T12:00:00Z'))
    const tomorrow = visitorPrompts(new Date('2026-12-10T12:00:00Z'))
    expect(today).toHaveLength(6)
    for (const p of today) expect(VISITOR_PROMPT_POOL).toContain(p)
    expect(today).not.toEqual(tomorrow)
  })

  it('Christmas tree farms nearby is in the December pool, as a plain search', () => {
    expect(VISITOR_PROMPT_POOL.find((p) => p.label === 'Christmas tree farms nearby')).toMatchObject({ q: 'christmas tree farm' })
  })
})

describe('F103.4 — the window never says MSA, CSA or metro', () => {
  // [guards F103.4 partial: the chat window's visitor, sign-up card, open and closed-town states; the waitlist role question included]
  it.each([
    ['the intro', { kind: 'visitor' as const }],
    ['the sign-up card', { kind: 'needs-profile' as const, displayName: '' }],
    ['an open town', { kind: 'member-open' as const, town: 'Sacramento' }],
    ['a closed town', { kind: 'member-closed' as const, market: { id: 'm', name: 'Yuba County, CA' }, standing: { combined: 3, target: 300 } }],
  ])('%s', (_name, viewer) => {
    const { container } = render(<ChatFrontDoor viewer={viewer} visitorPrompts={VISITOR_PROMPT_POOL.slice()} deps={{ onJoinWaitlist: vi.fn() }} />)
    if (viewer.kind === 'visitor') for (const p of INTRO_PROMPTS) fireEvent.click(screen.getByRole('button', { name: p.prompt }))
    expect(container.textContent).not.toMatch(/\b(MSA|CSA|metros?)\b/i)
  })

  it('the pattern sees the word', () => {
    expect(/\b(MSA|CSA|metros?)\b/i.test('your metro')).toBe(true)
  })
})
