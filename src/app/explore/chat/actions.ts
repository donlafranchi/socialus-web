'use server'

// #1666 One chat turn. Behind the `chat-agent` flag and a sign-in, so only builders and the operator reach the model.
import { flagOn } from '@/lib/flags/check'
import { createClient } from '@/lib/supabase-server'
import { loadBrowse, readSessionSeed } from '@/app/explore/load'
import { runChatAgent, ChatAgentError, type AgentReply, type ChatTurn } from '@/lib/chat-agent/agent'

export async function chatAgentAction(turns: ChatTurn[]): Promise<{ ok: true; reply: AgentReply } | { ok: false; error: string }> {
  if (!(await flagOn('chat-agent'))) return { ok: false, error: 'Chat is not on for this account.' }
  const supabase = await createClient()
  if (!(await supabase.auth.getUser()).data.user) return { ok: false, error: 'Sign in to chat.' }
  const seed = await readSessionSeed()
  try {
    const reply = await runChatAgent(Array.isArray(turns) ? turns : [], {
      search: async (query) => {
        const snap = await loadBrowse(null, null, { withMap: false, seed, search: query })
        return { town: snap.metro?.name ?? null, results: snap.results }
      },
    })
    return { ok: true, reply }
  } catch (error) {
    console.error('[chatAgentAction]', (error as Error).message)
    return { ok: false, error: error instanceof ChatAgentError ? error.message : 'Something went wrong. Try again.' }
  }
}
