// The front door is the chat window (guideline.onboarding-in-the-chat-window, proposed 2026-12-09).
//
// Everyone starts at the chat-search bar, the same for all:
//   1. intro prompts show; typing is not on yet;
//   2. a tap answers in two lines with at most one widget (fixed text, no AI call);
//   3. the fork: Sign up, or Keep looking;
//   4. keep looking: a typed search or a visitor prompt, each a plain search, never chat;
//   5. sign up, in this window: the zip first (the PM, 2026-12-09). An open town goes on to the phone,
//      its texted code, then one inline card; any other town waits by phone, with no account and no code;
//   6. back at the bar: an open town turns the bar on; a closed town shows how close it is to
//      opening and the waitlist, and search still works.
// No map unless asked. Every word is a draft until the PM approves the store proposals.
// Precedents: ChatGPT and Perplexity open signed out on a chat box with suggested prompts;
// Signal and WhatsApp sign in by phone and code, then ask a profile name inline.
'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowUp } from 'lucide-react'
import { FORK_LINE, FRONT_DOOR_COPY as C, INTRO_PROMPTS, SIGNUP_ZIP_KEY, searchHref, type IntroPrompt, type VisitorPrompt } from '@/lib/onboarding/front-door'
import { checkSignupZipAction, introPagesAction, joinWaitlistByPhoneAction, markWelcomedAction, type SignupZipResult, type WaitByPhoneResult } from '@/app/onboarding/actions'
import { joinMetroWaitlistAction } from '@/app/_actions/metro-waitlist-actions'
import { PhoneVerifyStep, phoneAdd, phoneSignIn, type PhoneAuth } from './PhoneVerifyStep'
import { ProfileCard } from './ProfileCard'
import { BrowseResultCard } from '@/components/browse/BrowseResultCard'
import { MetroWaitlistStep, type MetroOption } from '@/components/metro/MetroWaitlistStep'
import { GoalBar } from '@/components/open/GoalBar'
import { SIGNUP_ROLE_COPY, WAITING_COPY } from '@/lib/signup/waiting-copy'
import type { BrowseResult } from '@/lib/feed/browse-feed'
import type { SaveProfileInput, SaveProfileResult } from '@/app/onboarding/actions'

export type FrontDoorViewer =
  | { kind: 'visitor' }
  /** A login made before phone sign-in, while the phone check is on: it adds a phone first. */
  | { kind: 'needs-phone' }
  | { kind: 'needs-profile'; displayName: string }
  | { kind: 'member-open'; town: string | null }
  | { kind: 'member-closed'; market: MetroOption; standing: { combined: number; target: number } | null }

export interface FrontDoorDeps {
  phoneAuth?: PhoneAuth
  saveProfile?: (input: SaveProfileInput) => Promise<SaveProfileResult>
  loadPages?: () => Promise<BrowseResult[]>
  onJoinWaitlist?: typeof joinMetroWaitlistAction
  checkZip?: (zip: string) => Promise<SignupZipResult>
  waitByPhone?: typeof joinWaitlistByPhoneAction
  /** Tests: where a search or the end of sign-up goes. */
  navigate?: (url: string) => void
  refresh?: () => void
}

type Turn = { id: string; you: string; answer: string; widget: IntroPrompt['widget'] }
type Stage = 'intro' | 'looking' | 'zip' | 'phone' | 'wait'

export function ChatFrontDoor({
  viewer,
  visitorPrompts,
  startWithSignUp = false,
  next = null,
  markWelcomed = false,
  deps = {},
}: {
  viewer: FrontDoorViewer
  visitorPrompts: VisitorPrompt[]
  /** A "sign in first" link (a write tried signed out) opens straight on the phone step. */
  startWithSignUp?: boolean
  /** Where to go once signed up, when a write sent the person here. */
  next?: string | null
  /** F133 — the member's first look after sign-up: seeing it spends the mark, not tapping anything. */
  markWelcomed?: boolean
  deps?: FrontDoorDeps
}) {
  useEffect(() => {
    if (markWelcomed) void markWelcomedAction()
  }, [markWelcomed])

  const router = useRouter()
  const navigate = deps.navigate ?? ((url: string) => router.push(url))
  const refresh = deps.refresh ?? (() => router.refresh())

  const [stage, setStage] = useState<Stage>(startWithSignUp ? 'zip' : 'intro')
  const [turns, setTurns] = useState<Turn[]>([])
  const [waiting, setWaiting] = useState<{ zip: string; name: string } | null>(null)

  const asked = new Set(turns.map((t) => t.id))
  const ask = (p: IntroPrompt) => setTurns((ts) => [...ts, { id: p.id, you: p.prompt, answer: p.answer, widget: p.widget }])

  const member = viewer.kind === 'member-open' || viewer.kind === 'member-closed'
  // Searching is always open once past the intro; only step 1 keeps the bar off.
  const barOn = member || stage !== 'intro'
  const placeholder = member ? (viewer.kind === 'member-open' ? C.barMember : C.barSearch) : barOn ? C.barSearch : C.barIntro

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--color-surface)]" data-testid="front-door">
      <header className="gutter flex items-center gap-4 py-4">
        <Link href="/" className="text-title-2 text-[var(--color-accent)] hover:no-underline">
          SocialUs
        </Link>
        <nav aria-label="Primary" className="ml-auto flex items-center gap-4 text-body-sm">
          {member && <Link href="/explore">Explore</Link>}
          {member && <Link href="/you">You</Link>}
          {!member && <Link href="/about">About</Link>}
        </nav>
      </header>

      <main className="gutter mx-auto flex w-full max-w-read flex-1 flex-col gap-4 pb-4" aria-live="polite">
        {viewer.kind === 'visitor' && (
          <>
            {turns.map((t) => (
              <div key={t.id} className="space-y-2">
                <YouBubble>{t.you}</YouBubble>
                <UsBubble>
                  <p>{t.answer}</p>
                  {t.widget === 'pages' && <PagesWidget load={deps.loadPages ?? introPagesAction} />}
                  {t.widget === 'search' && <SearchWidget onSearch={(q) => navigate(searchHref(q))} />}
                </UsBubble>
              </div>
            ))}

            {stage === 'intro' && (
              <>
                <PromptList label="Questions about SocialUs">
                  {INTRO_PROMPTS.filter((p) => !asked.has(p.id)).map((p) => (
                    <PromptRow key={p.id} onClick={() => ask(p)} testId={`intro-${p.id}`}>
                      {p.prompt}
                    </PromptRow>
                  ))}
                </PromptList>
                {turns.length > 0 && <Fork onSignUp={() => setStage('zip')} onLook={() => setStage('looking')} />}
              </>
            )}

            {stage === 'looking' && (
              <>
                <UsBubble>
                  <p>{FORK_LINE}</p>
                  <button type="button" data-testid="fork-sign-up" onClick={() => setStage('zip')} className="btn-primary mt-3">
                    {C.signUp}
                  </button>
                </UsBubble>
                <VisitorPrompts prompts={visitorPrompts} />
              </>
            )}

            {stage === 'zip' && (
              <UsBubble>
                <ZipStep
                  check={deps.checkZip ?? checkSignupZipAction}
                  onOpen={(zip) => {
                    try {
                      sessionStorage.setItem(SIGNUP_ZIP_KEY, zip)
                    } catch {}
                    setStage('phone')
                  }}
                  onClosed={(zip, name) => {
                    setWaiting({ zip, name })
                    setStage('wait')
                  }}
                  onHaveAccount={() => setStage('phone')}
                />
              </UsBubble>
            )}

            {stage === 'wait' && waiting && (
              <UsBubble testId="wait-by-phone">
                <WaitByPhone
                  zip={waiting.zip}
                  name={waiting.name}
                  join={deps.waitByPhone ?? joinWaitlistByPhoneAction}
                  onSignUp={() => {
                    try {
                      sessionStorage.setItem(SIGNUP_ZIP_KEY, waiting.zip)
                    } catch {}
                    setStage('phone')
                  }}
                />
              </UsBubble>
            )}

            {stage === 'phone' && (
              <UsBubble>
                <PhoneVerifyStep auth={deps.phoneAuth ?? phoneSignIn} title={C.signUp} why={C.phoneAsk} onVerified={refresh} />
              </UsBubble>
            )}
          </>
        )}

        {viewer.kind === 'needs-phone' && (
          <UsBubble>
            <PhoneVerifyStep auth={deps.phoneAuth ?? phoneAdd} onVerified={refresh} />
          </UsBubble>
        )}

        {viewer.kind === 'needs-profile' && (
          <UsBubble>
            <p className="mb-3">{C.profileAsk}</p>
            <ProfileCard
              initialDisplayName={viewer.displayName}
              save={deps.saveProfile}
              onDone={() => (next ? navigate(next) : refresh())}
            />
          </UsBubble>
        )}

        {viewer.kind === 'member-open' && (
          <>
            <UsBubble testId="member-open">
              <p>{C.openHello(viewer.town)}</p>
            </UsBubble>
            <VisitorPrompts prompts={visitorPrompts} />
          </>
        )}

        {viewer.kind === 'member-closed' && (
          <>
            <UsBubble testId="member-closed">
              <p data-testid="waitlist-market">{C.closedHello(viewer.market.name)}</p>
              {viewer.standing && viewer.standing.target > 0 && (
                <div className="mt-3">
                  <GoalBar label="People" have={viewer.standing.combined} goal={viewer.standing.target} compact />
                </div>
              )}
              <p className="mt-3 text-body-sm text-[var(--color-fg-muted)]">{WAITING_COPY.notOpenBody}</p>
              <div className="mt-3">
                <MetroWaitlistStep market={viewer.market} onJoin={deps.onJoinWaitlist ?? joinMetroWaitlistAction} onDone={refresh} />
              </div>
            </UsBubble>
            <VisitorPrompts prompts={visitorPrompts} />
          </>
        )}
      </main>

      <ChatBar on={barOn} placeholder={placeholder} onSubmit={(q) => navigate(searchHref(q))} />

      <footer className="gutter flex justify-center gap-4 pb-4 text-caption text-[var(--color-fg-muted)]">
        <Link href="/about">About</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </div>
  )
}

/** Sign-up's first question: the zip, which alone decides whether the person signs up or waits (F103.3). */
function ZipStep({
  check,
  onOpen,
  onClosed,
  onHaveAccount,
}: {
  check: (zip: string) => Promise<SignupZipResult>
  onOpen: (zip: string) => void
  onClosed: (zip: string, name: string) => void
  onHaveAccount: () => void
}) {
  const [zip, setZip] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <form
      data-testid="zip-step"
      className="space-y-3"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        setBusy(true)
        setError(null)
        try {
          const res = await check(zip.trim())
          if (!res.ok) return setError(res.message)
          if (res.open) onOpen(zip.trim())
          else onClosed(zip.trim(), res.name)
        } catch {
          setError('Something went wrong. Try again.')
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2 className="text-title-2 text-[var(--color-fg)]">{C.signUp}</h2>
      <p className="text-body-sm text-[var(--color-fg-muted)]">{C.zipAsk}</p>
      <div>
        <label htmlFor="signup-zip" className="text-body-sm text-[var(--color-fg)]">
          Zip code
        </label>
        <input
          id="signup-zip"
          data-testid="signup-zip"
          className="input"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={5}
          value={zip}
          onChange={(e) => {
            setZip(e.target.value.replace(/\D/g, ''))
            setError(null)
          }}
        />
      </div>
      {error && (
        <p role="alert" data-testid="zip-error" className="text-body-sm text-[var(--color-danger,#b00)]">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy || zip.length < 5} className="btn-primary w-full disabled:opacity-75">
        Continue
      </button>
      <button type="button" onClick={onHaveAccount} className="press inline-flex min-h-11 w-full items-center justify-center text-body-sm text-[var(--color-fg-muted)] underline">
        {C.haveAccount}
      </button>
    </form>
  )
}

/**
 * Outside an open town: first, do they visit Sacramento often? A yes signs up like an open town, keeping their own
 * zip (the PM, 2026-12-10). A no leaves a mobile number and a side, on the waitlist. No account and no code. */
function WaitByPhone({
  zip,
  name,
  join,
  onSignUp,
}: {
  zip: string
  name: string
  join: (input: { zip: string; phone: string; role: 'creator' | 'patron' | '' }) => Promise<WaitByPhoneResult>
  onSignUp: () => void
}) {
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<'creator' | 'patron' | ''>('')
  const [visits, setVisits] = useState<'yes' | 'no' | ''>('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  if (done) return <p data-testid="waited">{C.waited(done)}</p>
  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        setBusy(true)
        setError(null)
        try {
          const res = await join({ zip, phone, role })
          if (res.ok) setDone(res.name)
          else setError(res.message)
        } catch {
          setError('Something went wrong. Try again.')
        } finally {
          setBusy(false)
        }
      }}
    >
      <p data-testid="waitlist-market" className="font-semibold">
        {WAITING_COPY.notOpen(name)}
      </p>
      <p className="text-body-sm text-[var(--color-fg-muted)]">
        {WAITING_COPY.notOpenBody}
      </p>
      <p data-testid="makers-note" className="text-body-sm text-[var(--color-fg-muted)]">
        {C.makersNote}
      </p>
      <fieldset className="space-y-2">
        <legend className="text-body-sm text-[var(--color-fg)]">{C.visitsAsk}</legend>
        <label className="flex min-h-11 items-center gap-3 text-body-sm">
          <input type="radio" name="wait-visits" checked={visits === 'yes'} onChange={() => setVisits('yes')} />
          Yes
        </label>
        <label className="flex min-h-11 items-center gap-3 text-body-sm">
          <input type="radio" name="wait-visits" checked={visits === 'no'} onChange={() => setVisits('no')} />
          No
        </label>
      </fieldset>
      {visits === 'yes' && (
        <button type="button" data-testid="visits-sign-up" onClick={onSignUp} className="btn-primary w-full">
          {C.visitsSignUp}
        </button>
      )}
      {visits === 'no' && (
        <>
          <p className="text-body-sm text-[var(--color-fg-muted)]">{C.waitAsk}</p>
      <div>
        <label htmlFor="wait-phone" className="text-body-sm text-[var(--color-fg)]">
          Mobile number
        </label>
        <input id="wait-phone" data-testid="wait-phone" type="tel" inputMode="tel" autoComplete="tel-national" className="input" placeholder="(916) 555-0134" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-body-sm text-[var(--color-fg)]">{SIGNUP_ROLE_COPY.legend}</legend>
        <label className="flex min-h-11 items-center gap-3 text-body-sm">
          <input type="radio" name="wait-role" checked={role === 'creator'} onChange={() => setRole('creator')} />
          {SIGNUP_ROLE_COPY.maker}
        </label>
        <label className="flex min-h-11 items-center gap-3 text-body-sm">
          <input type="radio" name="wait-role" checked={role === 'patron'} onChange={() => setRole('patron')} />
          {SIGNUP_ROLE_COPY.supporter}
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="text-body-sm text-[var(--color-danger,#b00)]">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn-primary w-full disabled:opacity-75">
        {C.waitButton}
      </button>
        </>
      )}
    </form>
  )
}

function YouBubble({ children }: { children: ReactNode }) {
  return <p className="ml-auto max-w-[85%] rounded-lg bg-[var(--color-accent)] px-4 py-2 text-body-sm text-white">{children}</p>
}

function UsBubble({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="max-w-full rounded-lg bg-[var(--color-bg)] p-4 text-body-sm text-[var(--color-fg)] shadow-sm">
      {children}
    </div>
  )
}

// Prompts are a quiet list of text rows, never chips (#951, Don 2026-10-18 [always]: typography,
// spacing and quiet text links).
function PromptList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="divide-y divide-[var(--color-border)] border-y border-[var(--color-border)]">
      {children}
    </ul>
  )
}

const ROW = 'press flex min-h-tap w-full items-center text-left text-body-sm font-medium text-[var(--color-fg)] underline-offset-4 hover:underline'

function PromptRow({ children, onClick, testId }: { children: ReactNode; onClick: () => void; testId?: string }) {
  return (
    <li>
      <button type="button" data-testid={testId} onClick={onClick} className={ROW}>
        {children}
      </button>
    </li>
  )
}

/** Visitor prompts are plain searches: links to Explore, never a message to the agent. */
function VisitorPrompts({ prompts }: { prompts: VisitorPrompt[] }) {
  return (
    <PromptList label="Try a search">
      {prompts.map((p) => (
        <li key={p.label}>
          <Link href={searchHref(p.q)} className={ROW} data-testid="visitor-prompt">
            {p.label}
          </Link>
        </li>
      ))}
    </PromptList>
  )
}

function Fork({ onSignUp, onLook }: { onSignUp: () => void; onLook: () => void }) {
  return (
    <div className="space-y-3" data-testid="fork">
      <UsBubble>
        <p>{FORK_LINE}</p>
      </UsBubble>
      <div className="flex gap-3">
        <button type="button" data-testid="fork-sign-up" onClick={onSignUp} className="btn-primary">
          {C.signUp}
        </button>
        <button type="button" data-testid="fork-keep-looking" onClick={onLook} className="btn-secondary">
          {C.keepLooking}
        </button>
      </div>
    </div>
  )
}

function PagesWidget({ load }: { load: () => Promise<BrowseResult[]> }) {
  const [pages, setPages] = useState<BrowseResult[] | null>(null)
  useEffect(() => {
    let live = true
    load()
      .then((rows) => live && setPages(rows))
      .catch(() => live && setPages([]))
    return () => {
      live = false
    }
  }, [load])
  if (pages === null) return <p className="mt-2 text-caption text-[var(--color-fg-muted)]">Loading…</p>
  if (pages.length === 0) return <p className="mt-2 text-caption text-[var(--color-fg-muted)]">{C.pagesEmpty}</p>
  return (
    <ul className="mt-3 space-y-3" data-testid="intro-pages">
      {pages.map((p) => (
        <BrowseResultCard key={p.resultId} result={p} />
      ))}
    </ul>
  )
}

function SearchWidget({ onSearch }: { onSearch: (q: string) => void }) {
  const [q, setQ] = useState('')
  return (
    <form
      role="search"
      className="mt-3 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        onSearch(q)
      }}
    >
      <input aria-label="Search" data-testid="intro-search" className="input flex-1" placeholder="Pottery class, tamales, a run club…" value={q} onChange={(e) => setQ(e.target.value)} />
      <button type="submit" className="btn-primary">
        Search
      </button>
    </form>
  )
}

/** The chat-search bar. Off until the fork (step 1); a search after it; for a member in an open town it is
 *  the chat box, and until the question router is built a typed question runs as a search. */
function ChatBar({ on, placeholder, onSubmit }: { on: boolean; placeholder: string; onSubmit: (q: string) => void }) {
  const [q, setQ] = useState('')
  return (
    <form
      role="search"
      data-testid="chat-bar"
      className="gutter sticky bottom-0 mx-auto flex w-full max-w-read gap-2 bg-[var(--color-surface)] py-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (on) onSubmit(q)
      }}
    >
      <input
        aria-label={placeholder}
        data-testid="chat-input"
        className="input flex-1"
        placeholder={placeholder}
        disabled={!on}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <button type="submit" aria-label="Send" disabled={!on} className="btn-primary inline-flex h-11 w-11 shrink-0 items-center justify-center !p-0 disabled:opacity-50">
        <ArrowUp aria-hidden className="size-5 shrink-0" />
      </button>
    </form>
  )
}
