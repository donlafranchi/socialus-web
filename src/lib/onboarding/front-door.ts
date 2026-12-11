// The front door is the chat window (guideline.onboarding-in-the-chat-window, proposed 2026-12-09).
// Every word here is a draft until the PM approves the store proposals it comes from
// (guideline.onboarding-intro-prompts, guideline.visitor-prompts) — [public-is-draft].
// Answers are fixed text, so a tap costs no AI call.

export type IntroWidget = 'none' | 'pages' | 'search'

export interface IntroPrompt {
  id: string
  prompt: string
  answer: string
  widget: IntroWidget
}

export const INTRO_PROMPTS: readonly IntroPrompt[] = [
  {
    id: 'what',
    prompt: 'What is SocialUs?',
    answer:
      'A place to find and support locals: the people, businesses and groups in your town. What you spend here comes back to where you live.',
    widget: 'none',
  },
  {
    id: 'who-for',
    prompt: 'Who’s it for?',
    answer:
      'Anyone who makes, sells, teaches or gathers people here: a farm, a shop, a band, a run club, and the neighbors who want to find them.',
    widget: 'pages',
  },
  {
    id: 'how',
    prompt: 'How do I use it?',
    answer:
      'Ask for what you’re after, like a pottery class or help painting a fence. You get an answer built for it, and the point is to meet in real life.',
    widget: 'search',
  },
  {
    id: 'who-on',
    prompt: 'Who’s on here?',
    answer: 'Every member is a real person with a real phone. You choose what you share and who sees it.',
    widget: 'none',
  },
]

export const FORK_LINE = 'Sign up with your phone to ask me anything, or keep looking around. Searching is always open.'

export const FRONT_DOOR_COPY = {
  signUp: 'Sign up',
  keepLooking: 'Keep looking',
  barIntro: 'Tap a question to start',
  barSearch: 'Search what’s local',
  barMember: 'Ask anything, or search',
  phoneAsk: 'What’s your mobile number? We’ll text you a code. Your number is never shown to anyone.',
  codeAsk: 'We texted you a 6-digit code. Enter it here.',
  profileAsk: 'You’re in. A few basics and you’re set.',
  openHello: (town: string | null) => (town ? `Welcome. You’re in ${town}. Ask me anything, or search.` : 'Welcome back. Ask me anything, or search.'),
  closedHello: (town: string) => `We’re not open in ${town} yet. Search still works, and chat turns on when your town opens.`,
  closedProgress: 'How close your town is to opening',
  pagesEmpty: 'Local Pages show here once your town opens.',
  zipAsk: 'First, what’s your zip code? It finds your town and is never shown to anyone.',
  haveAccount: 'Already a member? Sign in with your phone',
  // The outside-Sacramento card, to the PM's direction (2026-12-10).
  waitAsk: 'Leave your mobile number and we’ll text you when we open in your city. No account yet, and no code.',
  visitsAsk: 'Do you find yourself in Sacramento often, and want local places to shop and visit there?',
  makersNote: 'Make or sell things? We open a new city as soon as enough people there sign up, so signing up now brings us to you sooner.',
  visitsSignUp: 'Sign up with your phone',
  waitButton: 'Add me to the waitlist',
  waited: (town: string) => `You’re on the list for ${town}. We’ll text you when it opens. Searching is open now.`,
} as const

/** A visitor prompt is a plain search: `q` goes to Explore, never to the agent. */
export interface VisitorPrompt {
  label: string
  q: string
}

// Draft pool for Sacramento in December (guideline.visitor-prompts). It changes with the season.
export const VISITOR_PROMPT_POOL: readonly VisitorPrompt[] = [
  { label: 'Show me what’s around me', q: '' },
  { label: 'What’s on this weekend', q: 'this weekend' },
  { label: 'Farmers markets this week', q: 'farmers market' },
  { label: 'Christmas tree farms nearby', q: 'christmas tree farm' },
  { label: 'Holiday makers’ markets', q: 'holiday market' },
  { label: 'Live music tonight', q: 'live music' },
  { label: 'Free things to do with kids', q: 'free kids' },
  { label: 'Run clubs and walking groups', q: 'run club' },
]

export const VISITOR_PROMPTS_SHOWN = 6

/** About six at once, turning over by the day so the door does not read the same every visit. */
export function visitorPrompts(now: Date = new Date(), pool: readonly VisitorPrompt[] = VISITOR_PROMPT_POOL): VisitorPrompt[] {
  if (pool.length <= VISITOR_PROMPTS_SHOWN) return [...pool]
  const day = Math.floor(now.getTime() / 86_400_000)
  const start = day % pool.length
  return Array.from({ length: VISITOR_PROMPTS_SHOWN }, (_, i) => pool[(start + i) % pool.length])
}

/** Where a typed or tapped search goes: Explore, which searches the whole town server-side. */
export const searchHref = (q: string) => (q.trim() ? `/explore?q=${encodeURIComponent(q.trim())}` : '/explore')

/** The zip asked before the phone, carried across the sign-in on this device (sessionStorage). */
export const SIGNUP_ZIP_KEY = 'su_signup_zip'
