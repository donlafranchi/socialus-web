// #1558 — the new knowledge store's tools: the planning trees, guides,
// concepts, and one write verb. They read through row-level security as the
// caller's key (legal-domain records need legal access) and write only through
// the store's put_* functions. The old store is gone (#1583).

import { z } from 'zod'
import type { ClientBase } from 'pg'
import type { KnowledgeTool } from './tools'

const define = <S extends import('zod').ZodRawShape>(t: KnowledgeTool<S>) => t as unknown as KnowledgeTool

interface TreeNode {
  slug: string
  level: string
  name: string
  parent: string | null
  status: string
  built: string | null
  matched: boolean
}
interface Tree {
  matched: string[]
  frameworks: Record<string, TreeNode[]>
  serves: { from: string; to: string }[]
  gaps: { slug: string; gap: string }[]
}

const GAP_WORDS: Record<string, string> = { why: 'no why', serves: 'serves no opportunity' }

/** One line per node, indented under its parent; * marks what was asked for. */
export function treeText(ref: string, t: Tree): string {
  const out = [`${ref}: ${t.matched.join(', ')}`]
  for (const [fw, nodes] of Object.entries(t.frameworks)) {
    out.push(`${fw}:`)
    const kids = new Map<string | null, TreeNode[]>()
    for (const n of nodes) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n])
    const walk = (parent: string | null, depth: number) => {
      for (const n of kids.get(parent) ?? []) {
        const meta = [n.status, n.built && n.built !== n.status ? n.built : null].filter(Boolean).join(', ')
        out.push(`${'  '.repeat(depth + 1)}${n.slug}${n.matched ? ' *' : ''} (${meta}): ${n.name}`)
        walk(n.slug, depth + 1)
      }
    }
    // A node whose parent is not in this answer starts a path of its own.
    const present = new Set(nodes.map((n) => n.slug))
    for (const n of nodes) if (n.parent && !present.has(n.parent)) kids.set(null, [...(kids.get(null) ?? []), n])
    walk(null, 0)
  }
  if (t.serves.length) out.push('Serves:', ...t.serves.map((s) => `  ${s.from} serves ${s.to}`))
  out.push(t.gaps.length ? `Gaps: ${t.gaps.map((g) => `${g.slug}: ${GAP_WORDS[g.gap] ?? g.gap}`).join('; ')}` : 'Gaps: none')
  return out.join('\n')
}

/** What each put takes and allows, as the store's checks state it (#1640). */
export const FIELDS: Record<string, string[]> = {
  guide: ['slug', 'kind', 'name', 'text', 'why', 'domain', 'status', 'holds', 'until', 'was', 'check', 'extra'],
  concept: ['slug', 'name', 'text', 'why', 'domain', 'status', 'holds', 'until', 'other_names', 'broader', 'narrower', 'schema_org', 'was', 'extra'],
  node: ['slug', 'level', 'name', 'text', 'why', 'domain', 'status', 'built', 'was', 'code_area', 'extra', 'placements'],
  ask: ['slug', 'text', 'about', 'domain', 'status', 'extra'],
}
const CHECKS: Record<string, string> = {
  guides_kind_check: 'kind is one of: principle, guideline, rule, practice.',
  guides_status_check: 'status is one of: live, pm-reviewed, provisional, draft, needs-copywriter, proposed, retired. Nothing is deleted: retire with status.',
  concepts_status_check: 'status is one of: live, under-review, not-built, deferred, idea, provisional, proposed, retired.',
  nodes_status_check: 'status is one of: idea, planned, ruled, approved, live, building, built, later, dropped.',
  nodes_built_check: 'built is one of: built, part-built, not-built, or left out.',
  asks_status_check: 'status is open or answered.',
  guides_holds_check: 'holds is "always" or "for-now"; a principle takes none, so leave holds out.',
  concepts_holds_check: 'holds is "always" or "for-now", or left out.',
  guides_until_only_for_now: 'until goes only with holds "for-now".',
  slugs_slug_check: 'a slug is lowercase <kind or level>.<name>: letters, digits and dashes, e.g. guideline.owners-choose.',
}

/** A refusal in words that say what is allowed and the nearest fix. */
export async function explainRefusal(db: ClientBase, type: string, e: unknown): Promise<string> {
  const err = e as { message?: string; code?: string; constraint?: string }
  const said = err.message ?? String(e)
  const LISTS = { domains: 'select slug from knowledge.domains order by slug', edge_kinds: 'select slug from knowledge.edge_kinds order by slug' }
  const list = async (table: keyof typeof LISTS) => (await db.query(LISTS[table])).rows.map((r) => r.slug).join(', ')
  if (err.code === '42703' && FIELDS[type]) return `${said} A ${type} takes only: ${FIELDS[type].join(', ')}. Anything else goes in extra.`
  if (err.constraint && CHECKS[err.constraint]) return `Refused: ${CHECKS[err.constraint]}`
  if (err.constraint?.endsWith('_text_check')) return 'Refused: text is required and cannot be blank.'
  if (/^No such link kind/.test(said)) return `${said} Kinds now: ${await list('edge_kinds')}.`
  if (/^No such domain/.test(said)) return `${said} Domains now: ${await list('domains')}.`
  return said
}

const one = (r: Record<string, unknown>): string => {
  const meta = [r.kind, r.status, r.holds, r.domain].filter(Boolean).join(' · ')
  return `- ${r.slug} · ${meta}: ${r.text}`
}

export const V2_TOOLS: KnowledgeTool[] = [
  define({
    name: 'tree',
    description:
      'The why and the how of any work in one call. Give a node slug (feature.waitlist-join) or an old id (F076, CO-0002): get the path up and the ' +
      'children down in every tree it sits in (opportunity tree, delivery, story map), what serves what, and the gaps (a node with no why; a feature serving nothing).',
    input: { ref: z.string().min(1).describe('A node slug or an old record id.') },
    run: async (db, { ref }) => {
      const { rows } = await db.query<{ t: Tree | null }>('select knowledge.tree($1) as t', [ref])
      const t = rows[0]?.t
      if (!t) return { text: `No node ${ref} that this key can read.`, isError: true }
      return { text: treeText(ref, t) }
    },
  }),

  define({
    name: 'guides',
    description:
      'Principles, guidelines, rules and practices. Give a slug to read one in full (with what it serves and what serves it); otherwise search by words, ' +
      'old id (D-0039), domain or kind. Each line: slug, kind, status, whether it holds always or for now, domain.',
    input: {
      slug: z.string().optional().describe('One guide, in full.'),
      query: z.string().optional().describe('Words or an old id.'),
      domain: z.string().optional(),
      kind: z.enum(['principle', 'guideline', 'rule', 'practice']).optional(),
    },
    run: async (db, { slug, query, domain, kind }) => {
      if (slug) {
        const { rows } = await db.query('select knowledge.guide($1) as g', [slug])
        return rows[0]?.g ? { text: JSON.stringify(rows[0].g) } : { text: `No guide ${slug} that this key can read.`, isError: true }
      }
      const { rows } = await db.query('select * from knowledge.find_guides($1, $2, $3)', [query ?? '', domain ?? null, kind ?? null])
      return rows.length ? { text: rows.map(one).join('\n') } : { text: 'No guide matches.' }
    },
  }),

  define({
    name: 'concepts',
    description:
      'The nouns of the platform. Give a slug to read one in full (other names, broader and narrower, schema.org match, links both ways); otherwise search ' +
      'by name, other name, words or old id.',
    input: { slug: z.string().optional(), query: z.string().optional(), domain: z.string().optional() },
    run: async (db, { slug, query, domain }) => {
      if (slug) {
        const { rows } = await db.query('select knowledge.concept($1) as c', [slug])
        return rows[0]?.c ? { text: JSON.stringify(rows[0].c) } : { text: `No concept ${slug} that this key can read.`, isError: true }
      }
      const { rows } = await db.query('select * from knowledge.find_concepts($1, $2)', [query ?? '', domain ?? null])
      return rows.length
        ? { text: rows.map((r) => `${one(r)}${(r.other_names as string[]).length ? ` (also: ${(r.other_names as string[]).join(', ')})` : ''}`).join('\n') }
        : { text: 'No concept matches.' }
    },
  }),

  define({
    name: 'put',
    description:
      'Internal. Write to the new store: a guide, concept, node (with its placements) or ask, or a link between two slugs (type edge: from, to, rel). ' +
      'Every record carries a domain; a node sits under a parent exactly one level up in its framework. The PM\'s key edits every domain; a department key only its own. ' +
      'Answers created, changed or same; a refusal names the field, what is allowed and the nearest fix.',
    input: {
      type: z.enum(['guide', 'concept', 'node', 'ask', 'edge']),
      record: z.record(z.unknown()).describe('The record as in the seed; for an edge: {from, to, rel}.'),
      reason: z.string().min(1),
    },
    run: async (db, args) => {
      await db.query('savepoint knowledge_put')
      try {
        const out = await put(db, args)
        await db.query('release savepoint knowledge_put')
        return out
      } catch (e) {
        await db.query('rollback to savepoint knowledge_put')
        return { text: await explainRefusal(db, args.type, e), isError: true }
      }
    },
  }),
]

async function put(db: ClientBase, { type, record, reason }: { type: string; record: Record<string, unknown>; reason: string }) {
  if (type === 'edge') {
    const { from, to, rel } = record as { from?: string; to?: string; rel?: string }
    const { rows } = await db.query('select knowledge.put_edge($1, $2, $3, $4) as r', [from, to, rel, reason])
    return { text: JSON.stringify(rows[0].r) }
  }
  const sql = {
    guide: 'select knowledge.put_guide($1::jsonb, $2) as r',
    concept: 'select knowledge.put_concept($1::jsonb, $2) as r',
    node: 'select knowledge.put_node($1::jsonb, $2) as r',
    ask: 'select knowledge.put_ask($1::jsonb, $2) as r',
  }[type as 'guide' | 'concept' | 'node' | 'ask']
  const { rows } = await db.query(sql, [JSON.stringify(record), reason])
  return { text: JSON.stringify(rows[0].r) }
}
