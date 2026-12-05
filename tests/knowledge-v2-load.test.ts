import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { resolve } from 'node:path'
import { Client } from 'pg'
import { planLoad, readSeed, reportOf, runPlan, type Seed } from '../scripts/knowledge/v2-load'
import { enterStore, leaveStore } from '../scripts/knowledge/store'
import { requireRunnable } from './support/runnable'
import { databaseWriteSafety } from './support/write-safe'

const SEED = resolve(__dirname, '..', 'scripts', 'knowledge', 'v2-seed')
const seed = readSeed(SEED)

const tiny = (over: Partial<Seed> = {}): Seed => ({
  guides: [{ slug: 'principle.p', kind: 'principle', text: 't', status: 'live', holds: 'always', was: ['D-1'] }],
  ontology: [],
  trees: [],
  asks: [],
  ...over,
})

describe('the v2 loader plans only a seed that holds together', () => {
  it('plans the whole real seed', () => {
    const plan = planLoad(seed)
    expect(plan.problems).toEqual([])
    expect(plan.calls.filter((c) => c.file === 'guides')).toHaveLength(seed.guides.length)
    expect(plan.calls.filter((c) => c.file === 'ontology')).toHaveLength(seed.ontology.length)
    expect(plan.calls.filter((c) => c.file === 'trees').length + plan.held.length).toBeGreaterThanOrEqual(seed.trees.length)
  })

  it('loads the moved practices, each with a domain by its subject, and practice.talk-to-the-pm with the old store\'s words', () => {
    const slugs = seed.guides.map((g) => g.slug)
    expect(slugs).toContain('practice.talk-to-the-pm')
    const moved = readSeed(SEED).guides.filter((g) => ['practice.value-test', 'practice.builder-accounts', 'practice.planning-views'].includes(g.slug as string))
    expect(Object.fromEntries(moved.map((g) => [g.slug, g.domain]))).toEqual({ 'practice.value-test': 'building', 'practice.builder-accounts': 'telemetry-and-bugs', 'practice.planning-views': 'building' })
    expect(seed.guides.filter((g) => !g.domain)).toEqual([])
    expect(seed.guides.find((g) => g.slug === 'practice.talk-to-the-pm')?.text).toMatch(/^Say what changed for the PM and what it means, in plain words\./)
  })

  it('holds back only solution.direct-messaging (no opportunity is named for it yet)', () => {
    const plan = planLoad(seed)
    expect(plan.held.map((h) => h.split(':')[0])).toEqual(['solution.direct-messaging'])
  })

  it('a link, a parent or a principle that points at no slug fails the load', () => {
    const s = tiny({
      guides: [{ slug: 'guideline.g', kind: 'guideline', text: 't', status: 'live', holds: 'always', principle: 'principle.nope' }],
      ontology: [{ slug: 'concept.c', text: 't', status: 'live', links: [{ rel: 'has', to: 'concept.nope' }], broader: ['concept.nope2'] }],
      trees: [{ slug: 'solution.s', level: 'solution', name: 'S', status: 'idea', parent: 'opportunity.nope' }],
    })
    const p = planLoad(s).problems.join('\n')
    expect(p).toContain('principle principle.nope')
    expect(p).toContain('link concept.nope')
    expect(p).toContain('broader/narrower concept.nope2')
    expect(p).toContain('parent opportunity.nope')
  })

  it('a guide carries its own links, kept out of extra', () => {
    const plan = planLoad(tiny({ guides: [
      { slug: 'practice.a', kind: 'practice', text: 't', status: 'live', holds: 'always', links: [{ to: 'practice.b', rel: 'relates' }] },
      { slug: 'practice.b', kind: 'practice', text: 't', status: 'live', holds: 'always' },
    ] }))
    expect(plan.problems).toEqual([])
    expect(plan.calls.filter((c) => c.fn === 'put_edge').map((c) => c.args.slice(0, 3))).toEqual([['practice.a', 'practice.b', 'relates']])
    expect((plan.calls[0].args[0] as { extra: object }).extra).toEqual({})
    expect(planLoad(tiny({ guides: [{ slug: 'practice.a', kind: 'practice', text: 't', status: 'live', holds: 'always', links: ['practice.nope'] }] })).problems.join()).toContain('link practice.nope')
  })

  it('a repeated slug fails the load', () => {
    const g = { slug: 'principle.p', kind: 'principle', text: 't', status: 'live', holds: 'always' }
    expect(planLoad(tiny({ guides: [g, g] })).problems).toContain('the slug principle.p appears twice')
  })

  it('a node with no parent below the top is held with what sits under it, and the rest still loads', () => {
    const s = tiny({
      guides: [],
      trees: [
        { slug: 'solution.orphan', level: 'solution', name: 'O', status: 'idea', parent: null },
        { slug: 'assumption-test.under', level: 'assumption-test', name: 'U', status: 'planned', parent: 'solution.orphan' },
        { slug: 'outcome.top', level: 'outcome', name: 'T', status: 'approved', parent: null },
      ],
    })
    const plan = planLoad(s)
    expect(plan.problems).toEqual([])
    expect(plan.held.map((h) => h.split(':')[0])).toEqual(['solution.orphan', 'assumption-test.under'])
    expect(plan.calls.map((c) => (c.args[0] as { slug: string }).slug)).toEqual(['outcome.top'])
  })

  it('a node whose parent is two levels up is held, not loaded', () => {
    const s = tiny({
      guides: [],
      trees: [
        { slug: 'outcome.o', level: 'outcome', name: 'O', status: 'approved' },
        { slug: 'opportunity.p', level: 'opportunity', name: 'P', status: 'approved', parent: 'outcome.o' },
        { slug: 'assumption-test.skip', level: 'assumption-test', name: 'A', status: 'planned', parent: 'opportunity.p' },
      ],
    })
    const plan = planLoad(s)
    expect(plan.held).toHaveLength(1)
    expect(plan.held[0]).toContain('assumption-test.skip')
    expect(plan.calls).toHaveLength(2)
  })

  it('a record with no domain is building, and counted; one with a domain keeps it', () => {
    const s = tiny({ guides: [{ slug: 'principle.p', kind: 'principle', text: 't', status: 'live', holds: 'always', domain: 'finance' }, { slug: 'principle.q', kind: 'principle', text: 't', status: 'live', holds: 'always' }] })
    const plan = planLoad(s)
    expect(plan.calls.map((c) => (c.args[0] as { domain: string }).domain)).toEqual(['finance', 'building'])
    expect(plan.domainsDefaulted).toBe(1)
  })

  it('the two nodes the old store put outside building carry that domain in the seed', () => {
    const dom = Object.fromEntries(seed.trees.filter((n) => n.domain).map((n) => [n.slug, n.domain]))
    expect(dom).toEqual({ 'solution.registration-check': 'trust-and-safety', 'release-slice.sacramento-beta': 'communications' })
  })
})

const DATABASE_URL = process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL
const safety = databaseWriteSafety(DATABASE_URL, process.env)
const RUNNABLE = requireRunnable({
  claim: 'the real v2 seed loads into the store, and a second load changes nothing',
  available: safety.safe,
  remedy: `${safety.reason} Recipe in .env.local.example`,
})

describe.skipIf(!RUNNABLE)('the v2 loader against the store', () => {
  let db: Client
  beforeAll(async () => {
    db = new Client({ connectionString: DATABASE_URL })
    await db.connect()
  })
  afterAll(async () => {
    await db?.end()
  })

  it('loads the real seed, and loading it again changes nothing', async () => {
    const plan = planLoad(seed)
    await db.query('begin')
    try {
      await enterStore(db, 'v2-load-test', 'the PM')
      const first = await runPlan(db, plan)
      const second = await runPlan(db, plan)
      const count = (r: typeof first, k: 'created' | 'changed' | 'same') => Object.values(r.perFile).reduce((n, f) => n + f[k], 0)
      expect(count(first, 'created')).toBe(plan.calls.filter((c) => c.fn !== 'put_edge').length + plan.calls.filter((c) => c.fn === 'put_edge').length)
      expect(count(second, 'created') + count(second, 'changed')).toBe(0)
      const { rows } = await db.query(`select count(*)::int as n from knowledge.guides`)
      expect(rows[0].n).toBe(seed.guides.length)
      const tree = await db.query(`select knowledge.tree('F076') as t`)
      expect(Object.keys(tree.rows[0].t.frameworks).sort()).toEqual(['delivery', 'opportunity-tree', 'story-map'])
      await leaveStore(db, 'v2-load-test')
    } finally {
      await db.query('rollback')
    }
  }, 60_000)
  it('a record changed live since the last load is kept and named, unless forced', async () => {
    const plan = planLoad(seed)
    const slug = 'principle.purpose'
    await db.query('begin')
    try {
      await enterStore(db, 'v2-load-test', 'the PM')
      await runPlan(db, plan)
      const g = (await db.query(`select knowledge.guide($1) as g`, [slug])).rows[0].g.guide
      const live = Object.fromEntries(['slug', 'kind', 'name', 'why', 'domain', 'status', 'holds', 'until', 'was', 'extra'].map((k) => [k, g[k]]))
      await db.query(`select knowledge.put_guide($1::jsonb, 'changed live')`, [JSON.stringify({ ...live, check: g.check_by, text: 'Changed live.' })])
      const stale = await runPlan(db, plan)
      expect(stale.keptLive).toEqual([slug])
      expect(reportOf(stale, false)).toContain(`live is newer: ${slug}`)
      expect((await db.query(`select text from knowledge.guides where slug = $1`, [slug])).rows[0].text).toBe('Changed live.')
      const forced = await runPlan(db, plan, { force: true })
      expect(forced.keptLive).toEqual([])
      expect((await db.query(`select text from knowledge.guides where slug = $1`, [slug])).rows[0].text).not.toBe('Changed live.')
      await leaveStore(db, 'v2-load-test')
    } finally {
      await db.query('rollback')
    }
  }, 60_000)
})
