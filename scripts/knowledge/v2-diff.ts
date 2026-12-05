// #1621 — says where the seed (scripts/knowledge/v2-seed) and the live store
// differ, so a loader re-run never quietly undoes a live change. Reads the
// store through its own MCP route with KNOWLEDGE_KEY; writes nothing.
// Covers guides, concepts and the links that touch them; tree nodes have no
// list call yet and are not compared.
//
// Run: KNOWLEDGE_KEY=… npx tsx scripts/knowledge/v2-diff.ts [--seed <dir>]
// Exits 1 when they differ.

import { resolve } from 'node:path'
import { planLoad, readSeed } from './v2-load'

const URL = process.env.KNOWLEDGE_URL ?? 'https://www.socialus.org/api/knowledge/mcp'
type Json = Record<string, unknown>

async function call(name: string, args: Json): Promise<string> {
  for (let i = 0; ; i++) {
    const r = await fetch(URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.KNOWLEDGE_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    })
    const line = (await r.text()).split('\n').find((l) => l.startsWith('data: '))
    if (line) return JSON.parse(line.slice(6)).result.content[0].text as string
    if (i === 3) throw new Error(`the store did not answer ${name} (HTTP ${r.status})`)
    await new Promise((s) => setTimeout(s, 1000 * (i + 1)))
  }
}

/** Every slug a list call can reach; a full page (25) is split by the next character. */
async function every(tool: string, prefixes: string[]): Promise<string[]> {
  const out = new Set<string>()
  const go = async (q: string): Promise<void> => {
    const found = (await call(tool, { query: q })).split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2).split(' · ')[0])
    found.forEach((s) => out.add(s))
    if (found.length >= 25) for (const c of 'abcdefghijklmnopqrstuvwxyz0123456789-') await go(q + c)
  }
  for (const p of prefixes) await go(p)
  return [...out].sort()
}

const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Json)[k])])) : v
const empty = (v: unknown) => v == null || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v as Json).length)
const same = (a: unknown, b: unknown) => (empty(a) && empty(b)) || JSON.stringify(sorted(a ?? null)) === JSON.stringify(sorted(b ?? null))

async function main() {
  if (!process.env.KNOWLEDGE_KEY) throw new Error('KNOWLEDGE_KEY is not set.')
  const at = process.argv.indexOf('--seed')
  const plan = planLoad(readSeed(at > 0 ? process.argv[at + 1] : resolve(__dirname, 'v2-seed')))
  const seed = { guide: new Map<string, Json>(), concept: new Map<string, Json>() }
  const seedLinks = new Set<string>()
  for (const c of plan.calls) {
    if (c.fn === 'put_guide') seed.guide.set((c.args[0] as Json).slug as string, c.args[0] as Json)
    if (c.fn === 'put_concept') seed.concept.set((c.args[0] as Json).slug as string, c.args[0] as Json)
    if (c.fn === 'put_edge') seedLinks.add(`${c.args[0]} ${c.args[2]} ${c.args[1]}`)
  }

  const out: string[] = []
  const liveLinks = new Set<string>()
  const read = new Set<string>()
  const kinds = [
    { type: 'guide' as const, tool: 'guides', prefixes: ['principle.', 'guideline.', 'rule.', 'practice.'],
      fields: ['kind', 'name', 'text', 'why', 'status', 'domain', 'holds', 'until', 'was', ['check', 'check_by'], 'extra'] },
    { type: 'concept' as const, tool: 'concepts', prefixes: ['concept.'],
      fields: ['name', 'text', 'why', 'status', 'domain', 'holds', 'until', 'was', 'other_names', 'broader', 'narrower', 'schema_org', 'extra'] },
  ]
  for (const k of kinds) {
    const live = await every(k.tool, k.prefixes)
    for (const slug of live) {
      read.add(slug)
      const got = JSON.parse(await call(k.tool, { slug })) as Json & { links: { from: string; rel: string; to: string }[] }
      for (const l of got.links) liveLinks.add(`${l.from} ${l.rel} ${l.to}`)
      const mine = seed[k.type].get(slug)
      if (!mine) { out.push(`live only: ${k.type} ${slug}`); continue }
      const theirs = got[k.type] as Json
      const differ = k.fields.filter((f) => { const [s, l] = Array.isArray(f) ? f : [f, f]; return !same(mine[s], theirs[l]) })
      if (differ.length) out.push(`differs: ${k.type} ${slug} (${differ.map((f) => (Array.isArray(f) ? f[0] : f)).join(', ')})`)
    }
    for (const slug of seed[k.type].keys()) if (!live.includes(slug)) out.push(`seed only: ${k.type} ${slug}`)
  }
  for (const l of liveLinks) if (!seedLinks.has(l)) out.push(`live only: link ${l}`)
  for (const l of seedLinks) { const [from, , to] = l.split(' '); if ((read.has(from) || read.has(to)) && !liveLinks.has(l)) out.push(`seed only: link ${l}`) }

  console.log(out.length ? out.join('\n') : `Seed and live agree (${read.size} guides and concepts, and their links).`)
  process.exit(out.length ? 1 : 0)
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(2) })
