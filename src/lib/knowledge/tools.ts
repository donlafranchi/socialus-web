// #1558 — the knowledge store's tools, as one list. The route
// (src/app/api/knowledge/[transport]/route.ts) registers every entry; each is
// a name, words for whoever calls it, an input shape, and a run that takes a
// connection already holding the caller's key. Answers are plain text, kept
// short: the caller reads them into its own context. The old store's verbs
// (live, search, get, history and the like) went with it (#1583); the tools
// themselves are in ./v2.
//
// Words in these descriptions say what each verb returns. They name no model
// and no agent: any caller holding a key reads the same thing (F125.6).

import { z, type ZodRawShape } from 'zod'
import type { ClientBase } from 'pg'
import { V2_TOOLS } from './v2'

export interface ToolResult {
  text: string
  isError?: boolean
}

export interface KnowledgeTool<S extends ZodRawShape = ZodRawShape> {
  name: string
  description: string
  input: S
  run: (db: ClientBase, args: z.infer<z.ZodObject<S>>) => Promise<ToolResult>
}

export const TOOLS: KnowledgeTool[] = [...V2_TOOLS] // tree, guides, concepts, put

/**
 * Run one verb on a connection holding the caller's key. Inside a savepoint,
 * so a refusal from the store becomes an answer in words and the caller's
 * transaction carries on.
 */
export async function runTool(db: ClientBase, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const tool = TOOLS.find((t) => t.name === name)
  if (!tool) return { text: `No verb ${name}.`, isError: true }
  const parsed = z.object(tool.input).safeParse(args)
  if (!parsed.success) return { text: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'), isError: true }
  await db.query('savepoint knowledge_tool')
  try {
    const out = await tool.run(db, parsed.data)
    await db.query('release savepoint knowledge_tool')
    return out
  } catch (e) {
    await db.query('rollback to savepoint knowledge_tool')
    const message = e instanceof Error ? e.message : String(e)
    return { text: message, isError: true }
  }
}
