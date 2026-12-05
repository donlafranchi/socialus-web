// #1558 — loads the v2 seed (scripts/knowledge/v2-seed/*.json) into the new
// knowledge tables. Re-runnable (an identical record is a no-op), one
// transaction, written only through the store's put_* functions as the store's
// own login with a key minted for this run.
//
// It refuses the whole load, writing nothing, when any slug or link points
// nowhere, or a slug repeats. (The old store is gone, #1583: a `was` id is
// history, kept as written and no longer checked.) A node
// the store itself would refuse (below the top of its framework with no
// parent) is not loaded and is reported, with whatever hangs off it.
//
// A record with no `domain` is `building`; the report counts them.
//
// Run: tsx scripts/knowledge/v2-load.ts [--commit] [--force] [--seed <dir>]  (DATABASE_URL, admin)
// Without --commit it does everything and rolls back. A record changed live since
// the last load is left as live is and listed, unless --force (#1639).

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Client, type ClientBase } from 'pg'
import { enterStore, leaveStore } from './store'

type Json = Record<string, unknown>
export interface Seed {
  guides: Json[]
  ontology: Json[]
  trees: Json[]
  asks: Json[]
}

export interface Call {
  fn: 'put_guide' | 'put_concept' | 'put_node' | 'put_ask' | 'put_edge'
  file: 'guides' | 'ontology' | 'trees' | 'asks' | 'links'
  args: unknown[]
}
export interface Plan {
  calls: Call[]
  /** Reasons the whole load is refused. */
  problems: string[]
  /** Nodes the store would refuse, left out, with why. */
  held: string[]
  domainsDefaulted: number
  /** Records that gave no status, loaded as proposed. */
  statusDefaulted: string[]
}

export const DEFAULT_DOMAIN = 'building'
export const REASON = 'Knowledge v2 seed (#1558), reviewed section by section with the PM'

const HOLDS: Record<string, [string | null, string | null]> = {
  'for-now': ['for-now', null],
  always: ['always', null],
  lasting: ['always', null],
  'until-launch': ['for-now', 'launch'],
  'while-one-person-team': ['for-now', 'the team is one person'],
  'until-more-data': ['for-now', 'more data'],
  guideline: [null, null],
}

const FRAMEWORK_OF: Record<string, string> = {
  outcome: 'opportunity-tree', opportunity: 'opportunity-tree', solution: 'opportunity-tree', 'assumption-test': 'opportunity-tree',
  'strategic-theme': 'delivery', epic: 'delivery', feature: 'delivery', story: 'delivery',
  'story-map': 'story-map', activity: 'story-map', step: 'story-map', 'release-slice': 'story-map',
}
const TOP = new Set(['outcome', 'strategic-theme', 'story-map'])
/** Mirrors knowledge.levels: a parent sits exactly one rank up in the same framework. */
const RANK: Record<string, Record<string, number>> = {
  'opportunity-tree': { outcome: 1, opportunity: 2, solution: 3, 'assumption-test': 4 },
  delivery: { 'strategic-theme': 1, epic: 2, feature: 3, story: 4 },
  'story-map': { 'story-map': 1, activity: 2, 'release-slice': 2, step: 3, story: 4 },
}
const REL: Record<string, string> = { related: 'relates', relates: 'relates', has: 'has', 'part-of': 'part-of', 'kind-of': 'kind-of' }

const take = (r: Json, keys: string[]): Json => Object.fromEntries(keys.filter((k) => r[k] !== undefined).map((k) => [k, r[k]]))
const rest = (r: Json, drop: string[]): Json => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.includes(k)))
const list = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : v ? [v as string] : [])

function holdsOf(r: Json, problems: string[]): { holds: string | null; until: string | null; given: string | null } {
  const given = (r.holds as string | undefined) ?? null
  if (given === null) return { holds: null, until: null, given }
  const m = HOLDS[given]
  if (!m) {
    problems.push(`${r.slug}: holds "${given}" is not one the store knows`)
    return { holds: null, until: null, given }
  }
  return { holds: m[0], until: m[1], given }
}

export function planLoad(seed: Seed): Plan {
  const problems: string[] = []
  const held: string[] = []
  const calls: Call[] = []
  let domainsDefaulted = 0
  const statusDefaulted: string[] = []

  // Slugs: unique across every file.
  const all = [...seed.guides, ...seed.ontology, ...seed.trees, ...seed.asks]
  const slugs = new Set<string>()
  for (const r of all) {
    const s = r.slug as string
    if (!s) problems.push(`a record has no slug: ${JSON.stringify(r).slice(0, 80)}`)
    else if (slugs.has(s)) problems.push(`the slug ${s} appears twice`)
    slugs.add(s)
  }

  // Which nodes the store would refuse: no parent below the top, and anything under one.
  const treeBy = new Map(seed.trees.map((n) => [n.slug as string, n]))
  const refused = new Set<string>()
  for (const n of seed.trees) {
    if (!TOP.has(n.level as string) && !n.parent) {
      refused.add(n.slug as string)
      held.push(`${n.slug}: a ${n.level} with no parent one level up (the store refuses it); its opportunity needs naming`)
    }
  }
  for (const n of seed.trees) {
    const s = n.slug as string
    const parent = n.parent ? treeBy.get(n.parent as string) : undefined
    if (refused.has(s) || !parent) continue
    const fw = FRAMEWORK_OF[n.level as string]
    const mine = RANK[fw]?.[n.level as string]
    const theirs = RANK[fw]?.[parent.level as string]
    if (mine !== undefined && theirs !== mine - 1) {
      refused.add(s)
      held.push(`${s}: its parent ${parent.slug} is not exactly one level up from a ${n.level} in ${fw} (the store refuses it)`)
    }
  }
  for (let again = true; again; ) {
    again = false
    for (const n of seed.trees) {
      const s = n.slug as string
      if (refused.has(s)) continue
      const ps = [n.parent, n.map_step].filter(Boolean) as string[]
      if (ps.some((p) => refused.has(p))) {
        refused.add(s)
        held.push(`${s}: sits under a held node`)
        again = true
      }
    }
  }

  const domainOf = (r: Json): string => {
    if (r.domain) return r.domain as string
    domainsDefaulted++
    return DEFAULT_DOMAIN
  }
  const statusOf = (r: Json): string => {
    if (r.status) return r.status as string
    statusDefaulted.push(r.slug as string)
    return 'proposed'
  }
  const target = (from: string, to: unknown, what: string) => {
    if (typeof to !== 'string' || !slugs.has(to)) problems.push(`${from}: ${what} ${String(to)} is not a slug in the seed`)
  }
  const edge = (from: string, to: string, rel: string) => {
    if (refused.has(from) || refused.has(to)) return
    calls.push({ fn: 'put_edge', file: 'links', args: [from, to, rel, REASON] })
  }

  const links = (slug: string, r: Json) => {
    for (const l of (r.links as unknown[]) ?? []) {
      const to = typeof l === 'string' ? l : ((l as Json).to as string)
      const rel = typeof l === 'string' ? 'relates' : REL[(l as Json).rel as string]
      if (!rel) problems.push(`${slug}: link kind ${(l as Json).rel} is not one the store knows`)
      target(slug, to, 'link')
      if (rel) edge(slug, to, rel)
    }
  }

  // Guides.
  for (const r of seed.guides) {
    const h = holdsOf(r, problems)
    const slug = r.slug as string
    const extra = { ...rest(r, ['slug', 'kind', 'name', 'text', 'why', 'domain', 'status', 'holds', 'was', 'check', 'principle', 'serves_by', 'links']), ...(h.holds === null && h.given ? { holds_as_given: h.given } : {}) }
    calls.push({
      fn: 'put_guide', file: 'guides',
      args: [{ ...take(r, ['slug', 'kind', 'name', 'text', 'why', 'was', 'check']), status: statusOf(r), domain: domainOf(r), holds: h.holds, until: h.until, extra }, REASON],
    })
    if (r.principle) { target(slug, r.principle, 'principle'); edge(slug, r.principle as string, 'serves') }
    for (const p of list(r.serves_by)) { target(slug, p, 'serves_by'); edge(p, slug, 'serves') }
    links(slug, r)
  }

  // Concepts.
  for (const r of seed.ontology) {
    const h = holdsOf(r, problems)
    const slug = r.slug as string
    const extra = rest(r, ['slug', 'name', 'text', 'why', 'domain', 'status', 'holds', 'other_names', 'broader', 'narrower', 'schema_org', 'was', 'links'])
    calls.push({
      fn: 'put_concept', file: 'ontology',
      args: [{ ...take(r, ['slug', 'name', 'text', 'why', 'other_names', 'broader', 'narrower', 'schema_org', 'was']), status: statusOf(r), domain: domainOf(r), holds: h.holds, until: h.until, extra }, REASON],
    })
    for (const b of [...list(r.broader), ...list(r.narrower)]) target(slug, b, 'broader/narrower')
    links(slug, r)
  }

  // Trees: parents first.
  const depth = (s: string, seen = new Set<string>()): number => {
    const n = treeBy.get(s)
    if (!n || seen.has(s)) return 0
    seen.add(s)
    return Math.max(0, ...[n.parent, n.map_step].filter(Boolean).map((p) => 1 + depth(p as string, seen)))
  }
  const ordered = [...seed.trees].sort((a, b) => depth(a.slug as string) - depth(b.slug as string))
  for (const n of ordered) {
    const slug = n.slug as string
    const level = n.level as string
    if (!FRAMEWORK_OF[level]) problems.push(`${slug}: level ${level} is in no framework`)
    if (!slug.startsWith(`${level}.`)) problems.push(`${slug}: the slug does not start with its level ${level}`)
    for (const k of ['parent', 'serves', 'map_step', 'release_slice', 'story_map', 'principle']) if (n[k]) for (const t of list(n[k])) target(slug, t, k)
    for (const t of list(n.depends_on)) target(slug, t, 'depends_on')
    if (refused.has(slug)) continue
    const placements: Json[] = [{ framework: FRAMEWORK_OF[level], parent: n.parent ?? null }]
    if (level === 'story') placements.push({ framework: 'story-map', parent: n.map_step ?? null })
    const extra = rest(n, ['slug', 'view', 'level', 'name', 'text', 'why', 'parent', 'status', 'built', 'was', 'code_area', 'serves', 'map_step', 'release_slice', 'story_map', 'depends_on', 'principle'])
    calls.push({
      fn: 'put_node', file: 'trees',
      args: [{ ...take(n, ['slug', 'level', 'name', 'text', 'why', 'built', 'was', 'code_area']), status: statusOf(n), domain: domainOf(n), extra, placements }, REASON],
    })
    for (const t of list(n.serves)) edge(slug, t, 'serves')
    if (n.principle) edge(slug, n.principle as string, 'serves')
    for (const t of list(n.story_map)) edge(slug, t, 'story_map')
    for (const t of list(n.release_slice)) edge(slug, t, 'release_slice')
    for (const t of list(n.depends_on)) edge(slug, t, 'depends_on')
  }

  // Asks.
  for (const a of seed.asks) {
    calls.push({
      fn: 'put_ask', file: 'asks',
      args: [{ ...take(a, ['slug', 'text', 'about', 'status']), domain: domainOf(a), extra: rest(a, ['slug', 'text', 'about', 'domain', 'status']) }, REASON],
    })
  }

  // Nodes first, then links (a link needs both ends).
  const rank = (c: Call) => (c.fn === 'put_edge' ? 1 : 0)
  calls.sort((a, b) => rank(a) - rank(b))
  return { calls, problems, held, domainsDefaulted, statusDefaulted }
}

/** The practices moved out of the practices list, each in the domain of its subject (the PM's key edits every domain for now). */
export const MOVED_DOMAINS: Record<string, string> = {
  'practice.design-for-one-part-time-operator': 'building',
  'practice.members-self-correct-first': 'trust-and-safety',
  'practice.no-bare-vague-terms': 'communications',
  'practice.value-test': 'building',
  'practice.untagged-rulings-are-for-now': 'building',
  'practice.planning-views': 'building',
  'practice.builder-accounts': 'telemetry-and-bugs',
  'practice.flags-of-our-own': 'building',
  'practice.load-sim-and-checkpoints': 'telemetry-and-bugs',
}

export function readSeed(dir: string): Seed {
  const read = (f: string) => JSON.parse(readFileSync(resolve(dir, f), 'utf8')) as Json[]
  const moved = read('moved-out-of-practices.json').map((r) => {
    const domain = MOVED_DOMAINS[r.slug as string]
    if (!domain) throw new Error(`${r.slug} is a moved practice with no domain chosen in MOVED_DOMAINS.`)
    return { ...r, domain }
  })
  return { guides: [...read('guides.json'), ...moved, ...read('added-practices.json')], ontology: read('ontology.json'), trees: read('trees.json'), asks: read('asks.json') }
}

export interface LoadReport {
  perFile: Record<string, { created: number; changed: number; same: number }>
  held: string[]
  domainsDefaulted: number
  statusDefaulted: string[]
  /** #1639: records last changed live (not by a load) that this seed would overwrite; left as live is. */
  keptLive: string[]
}

/**
 * Runs the plan inside the caller's transaction, already acting as the store's login.
 * A record whose last write was not a load was changed live; if the seed would change it, the
 * live record stays and is listed, unless `force` (#1639). Links only add, so they always load.
 */
export async function runPlan(db: ClientBase, plan: Plan, opts: { force?: boolean } = {}): Promise<LoadReport> {
  const perFile: LoadReport['perFile'] = {}
  const keptLive: string[] = []
  for (const c of plan.calls) {
    const slug = c.fn === 'put_edge' ? null : ((c.args[0] as Json).slug as string)
    const last = slug && !opts.force
      ? (await db.query<{ reason: string }>('select reason from knowledge.v2_history where slug = $1 order by version desc limit 1', [slug])).rows[0]?.reason
      : undefined
    const guard = last !== undefined && last !== REASON
    if (guard) await db.query('savepoint keep_live')
    const sql = `select knowledge.${c.fn}(${c.args.map((_, i) => `$${i + 1}`).join(', ')}) as r`
    const { rows } = await db.query<{ r: { result: 'created' | 'changed' | 'same' } }>(sql, c.args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : a)))
    if (guard && rows[0].r.result === 'changed') {
      await db.query('rollback to savepoint keep_live')
      keptLive.push(slug as string)
      continue
    }
    if (guard) await db.query('release savepoint keep_live')
    const f = (perFile[c.file] ??= { created: 0, changed: 0, same: 0 })
    f[rows[0].r.result]++
  }
  return { perFile, held: plan.held, domainsDefaulted: plan.domainsDefaulted, statusDefaulted: plan.statusDefaulted, keptLive }
}

export function reportOf(r: LoadReport, commit: boolean): string {
  return [
    `## Knowledge v2 load ${commit ? '' : '(dry run, rolled back)'}`,
    '',
    ...Object.entries(r.perFile).map(([f, c]) => `- ${f}: ${c.created} created, ${c.changed} changed, ${c.same} unchanged`),
    `- Records with no domain of their own, put in ${DEFAULT_DOMAIN}: ${r.domainsDefaulted}`,
    ...(r.statusDefaulted.length ? [`- No status given, loaded as proposed: ${r.statusDefaulted.join(', ')}`] : []),
    ...(r.held.length ? ['', 'Not loaded (the store refuses them):', ...r.held.map((h) => `- ${h}`)] : []),
    ...(r.keptLive.length ? ['', 'Not loaded: live is newer than the seed (copy live into the seed, or load with --force to overwrite):', ...r.keptLive.map((s) => `- live is newer: ${s}`)] : []),
  ].join('\n')
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set.')
  const i = process.argv.indexOf('--seed')
  const dir = i === -1 ? resolve(__dirname, 'v2-seed') : resolve(process.argv[i + 1])
  const commit = process.argv.includes('--commit')
  const force = process.argv.includes('--force')
  const agent = `v2-load-${new Date().toISOString().slice(0, 10)}-${process.env.GITHUB_RUN_ID ?? 'local'}`
  const db = new Client({ connectionString: url })
  await db.connect()
  try {
    await db.query('begin')
    const plan = planLoad(readSeed(dir))
    if (plan.problems.length) throw new Error(`Nothing was written. The seed does not hold together:\n- ${plan.problems.join('\n- ')}`)
    await enterStore(db, agent, 'the PM')
    const report = await runPlan(db, plan, { force })
    await leaveStore(db, agent)
    const text = reportOf(report, commit)
    console.log(text)
    if (process.env.GITHUB_STEP_SUMMARY) (await import('node:fs')).appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n')
    await db.query(commit ? 'commit' : 'rollback')
  } catch (e) {
    await db.query('rollback').catch(() => {})
    throw e
  } finally {
    await db.end()
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
