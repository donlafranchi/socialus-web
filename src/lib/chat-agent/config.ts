// #1666 The chat agent's provider and model (the PM, 2026-12-10: "Use haiku for the chat agent"; OpenRouter: "Add").
// Both read from Vercel's environment, so a swap needs no deploy:
//   CHAT_AGENT_PROVIDER  openrouter | anthropic. Unset: OpenRouter once OPENROUTER_API_KEY is set, else Anthropic direct.
//   CHAT_AGENT_MODEL     any model the provider names. Unset: Haiku 5.5 on either.
// OpenRouter takes the same Messages request as Anthropic (openrouter.ai/docs, Anthropic Messages), so only the
// address, the key header and the model's name change.

type Env = Record<string, string | undefined>
export type ChatAgentProvider = 'openrouter' | 'anthropic'

export const CHAT_AGENT_DEFAULT_MODEL: Record<ChatAgentProvider, string> = {
  openrouter: 'anthropic/claude-haiku-5.5',
  anthropic: 'claude-haiku-5-5',
}

export function chatAgentProvider(env: Env = process.env): ChatAgentProvider {
  const named = env.CHAT_AGENT_PROVIDER?.trim().toLowerCase()
  if (named === 'openrouter' || named === 'anthropic') return named
  return env.OPENROUTER_API_KEY?.trim() ? 'openrouter' : 'anthropic'
}

export function chatAgentModel(env: Env = process.env): string {
  return env.CHAT_AGENT_MODEL?.trim() || CHAT_AGENT_DEFAULT_MODEL[chatAgentProvider(env)]
}

export interface ChatAgentEndpoint {
  url: string
  headers: Record<string, string>
}

/** Where to send a turn, with its key; null when the provider has no key. The key never leaves this object. */
export function chatAgentEndpoint(env: Env = process.env): ChatAgentEndpoint | null {
  const json = { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' }
  if (chatAgentProvider(env) === 'openrouter') {
    const key = env.OPENROUTER_API_KEY?.trim()
    return key ? { url: 'https://openrouter.ai/api/v1/messages', headers: { ...json, authorization: `Bearer ${key}`, 'x-title': 'SocialUs' } } : null
  }
  // Anthropic direct: its own key when set; until then the moderation key, so testing needs no new secret.
  const key = env.CHAT_AGENT_KEY?.trim() || env.ANTHROPIC_MODERATION_KEY?.trim()
  return key ? { url: 'https://api.anthropic.com/v1/messages', headers: { ...json, 'x-api-key': key } } : null
}

/** Room for any thinking the model does before it answers; the answer itself stays two lines by the prompt. */
export const CHAT_AGENT_MAX_TOKENS = 2000
/** Model calls per answer: search, maybe search again, show, answer. */
export const CHAT_AGENT_MAX_ROUNDS = 4
/** Turns of the conversation sent back each time. */
export const CHAT_AGENT_HISTORY = 12
export const CHAT_AGENT_MAX_INPUT = 500
