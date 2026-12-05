import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'
import { runTool } from '@/lib/knowledge/tools'
import { enterStore, leaveStore } from '../scripts/knowledge/store'
import { requireRunnable } from './support/runnable'
import { databaseWriteSafety } from './support/write-safe'

// #1640: every refusal from put names the field, what is allowed and the nearest fix.
const DATABASE_URL = process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL
const safety = databaseWriteSafety(DATABASE_URL, process.env)
const RUNNABLE = requireRunnable({
  claim: 'a refused put says what is allowed',
  available: safety.safe,
  remedy: `${safety.reason} Recipe in .env.local.example`,
})

const guide = (over: Record<string, unknown>) => ({ slug: 'guideline.refusal-test', kind: 'guideline', name: 'R', text: 't', why: 'w', status: 'live', holds: 'for-now', domain: 'building', ...over })

describe.skipIf(!RUNNABLE)('#1640: put refusals say what is allowed', () => {
  let db: Client
  beforeAll(async () => {
    db = new Client({ connectionString: DATABASE_URL })
    await db.connect()
    await db.query('begin')
    await enterStore(db, 'put-refusal-test', 'the PM')
  })
  afterAll(async () => {
    await leaveStore(db, 'put-refusal-test').catch(() => {})
    await db.query('rollback')
    await db.end()
  })
  const put = async (type: string, record: Record<string, unknown>) => {
    const out = await runTool(db, 'put', { type, record, reason: 'test' })
    expect(out.isError, out.text).toBe(true)
    return out.text
  }

  it.each([
    ['holds on a principle', 'guide', guide({ slug: 'principle.refusal-test', kind: 'principle', holds: 'guideline' }), /"always" or "for-now"; a principle takes none/],
    ['status', 'guide', guide({ status: 'done' }), /status is one of: live, pm-reviewed, .*retired/],
    ['kind', 'guide', guide({ slug: 'habit.refusal-test', kind: 'habit' }), /kind is one of: principle, guideline, rule, practice/],
    ['domain', 'guide', guide({ domain: 'pages' }), /Domains now: .*building.*trust-and-safety/],
    ['unknown fields', 'guide', guide({ order: 1, other_names: [] }), /No such field: .*A guide takes only: slug, kind, name, text, why, domain, status, holds, until, was, check, extra/],
    ['until without for-now', 'guide', guide({ holds: 'always', until: 'launch' }), /until goes only with holds "for-now"/],
    ['concept status', 'concept', { slug: 'concept.refusal-test', name: 'R', text: 't', status: 'done', domain: 'building' }, /status is one of: live, under-review/],
  ])('%s', async (_, type, record, want) => {
    expect(await put(type, record)).toMatch(want)
  })

  it('an unknown link kind lists the kinds and how to add one', async () => {
    await runTool(db, 'put', { type: 'guide', record: guide({}), reason: 'test' })
    await runTool(db, 'put', { type: 'guide', record: guide({ slug: 'guideline.refusal-test-2' }), reason: 'test' })
    const text = await put('edge', { from: 'guideline.refusal-test', to: 'guideline.refusal-test-2', rel: 'loves' })
    expect(text).toMatch(/new row in knowledge\.edge_kinds/)
    expect(text).toMatch(/Kinds now: .*relates.*serves/)
  })

  it('a refusal leaves the transaction usable', async () => {
    await put('guide', guide({ status: 'done' }))
    expect((await runTool(db, 'put', { type: 'guide', record: guide({ slug: 'guideline.refusal-test-3' }), reason: 'test' })).text).toMatch(/created/)
  })
})
