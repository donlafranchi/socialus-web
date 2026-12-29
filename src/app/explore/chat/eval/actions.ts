'use server'

// #1666 Runs the chat agent's test set on the live town, server side, so the key never leaves the server.
import { flagOn } from '@/lib/flags/check'
import { createClient } from '@/lib/supabase-server'
import { exploreReader, chatSearch } from '../search'
import { runChatAgent } from '@/lib/chat-agent/agent'
import { runEval, type EvalRow } from '@/lib/chat-agent/eval'

export async function runChatEvalAction(): Promise<{ ok: true; rows: EvalRow[] } | { ok: false; error: string }> {
  if (!(await flagOn('chat-agent'))) return { ok: false, error: 'Chat is not on for this account.' }
  const supabase = await createClient()
  if (!(await supabase.auth.getUser()).data.user) return { ok: false, error: 'Sign in first.' }
  const read = await exploreReader()
  const search = await chatSearch()
  const rows = await runEval(read, (turns) => runChatAgent(turns, { search }))
  for (const row of rows) console.info('[chat] eval', JSON.stringify(row))
  return { ok: true, rows }
}
