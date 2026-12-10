#!/usr/bin/env tsx
// #1666 Test posts for the chat agent (the PM, 2026-12-10: "Let's add posts to check these tests too"): one of every
// kind Sacramento had none of, plus a price, a free event and neighborhoods, on builder Pages, through the
// same handler a member's post goes through. Each headline starts "Sample ·" so it reads as one and can be found.
//
//   tsx scripts/chat-test-posts.ts list     what is there now
//   tsx scripts/chat-test-posts.ts add      add any that are missing (a second run adds nothing)
//   tsx scripts/chat-test-posts.ts remove   take them all down, through the same handler
//   scripts/chat-test-posts-remove.sql       the same in plain SQL, for the PM
//
// Needs DATABASE_URL. Production runs it through the "Chat test posts" workflow. Builder content as a whole goes
// with the "Builder content" workflow's delete.
import { Client } from 'pg'
import { getHandler } from '../src/actions'
import { resolveActionContext } from '../src/lib/action-context'
import { closePool } from '../src/actions/_lib/db'

const MARK = 'Sample · '
const DAY = 86_400_000

type Spec = { headline: string; body: string; kind: string; starts?: number; ends?: number; wonder?: { threshold: number } }

/** Times are offsets from now, in days. Bodies name the neighborhood and price, so search can find them. */
export const SPECS: Spec[] = [
  { kind: 'sale', headline: 'Handmade mugs 20% off', body: 'Sample post for testing the chat. Handmade stoneware mugs, $24 each (20% off) at our Midtown studio through Sunday.', starts: 0.01, ends: 5 },
  { kind: 'limited', headline: 'Only 10 sourdough loaves left today', body: 'Sample post for testing the chat. Ten sourdough loaves left, $8 a loaf, pick up in East Sacramento while they last.' },
  { kind: 'reminder', headline: 'Reminder: holiday sweater run Saturday', body: 'Sample post for testing the chat. Free holiday sweater fun run, 3 miles, meets at William Land Park. Bring a canned food donation.', starts: 2 },
  { kind: 'news', headline: 'New winter hours in Oak Park', body: 'Sample post for testing the chat. Our Oak Park shop is now open until 8pm on weekdays through the holidays.' },
  { kind: 'wonder', headline: "Who's in for a community mural?", body: 'Sample post for testing the chat. Proposing a community mural on the Broadway wall in Land Park. If 20 people are in, we will paint it in spring.', wonder: { threshold: 20 } },
  { kind: 'hiring', headline: 'Hiring a part-time barista', body: 'Sample post for testing the chat. Part-time barista, weekend shifts, $20 an hour plus tips, in Midtown. No experience needed.' },
  { kind: 'event', headline: 'Free yoga in the park tomorrow', body: 'Sample post for testing the chat. Free beginner yoga in Southside Park, all ages, bring a mat.', starts: 1, ends: 1.05 },
]

const need = (name: string) => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} is not set`)
  return v
}

async function existing(db: Client) {
  const { rows } = await db.query<{ id: string; headline: string; group_id: string; founder: string; page: string }>(
    `select p.id, p.headline, p.group_id, g.founder_member_id as founder, g.name as page
       from public.page_posts p join public.groups g on g.id = p.group_id
       join public.builders b on b.member_id = g.founder_member_id
      where p.headline like $1 and p.dissolved_at is null`,
    [`${MARK}%`],
  )
  return rows
}

/** Builder Pages that already show posts, so a new post shows where the town reads; one Page per post where it can. */
async function pages(db: Client) {
  const { rows } = await db.query<{ id: string; name: string; founder: string }>(
    `select g.id, g.name, g.founder_member_id as founder
       from public.groups g join public.builders b on b.member_id = g.founder_member_id and b.disabled_at is null
      where g.dissolved_at is null
      order by (select count(*) from public.page_posts p where p.group_id = g.id and p.dissolved_at is null) desc, g.name
      limit $1`,
    [SPECS.length],
  )
  if (!rows.length) throw new Error('No builder Pages to post on.')
  return rows
}

async function add(db: Client) {
  const have = new Set((await existing(db)).map((r) => r.headline))
  const targets = await pages(db)
  const create = getHandler('group.post_create')!
  const now = Date.now()
  let i = 0
  for (const s of SPECS) {
    const headline = MARK + s.headline
    const page = targets[i++ % targets.length]!
    if (have.has(headline)) continue
    await create(resolveActionContext({ actingMemberId: page.founder }), {
      groupId: page.id,
      kind: s.kind,
      headline,
      body: s.body,
      ...(s.starts !== undefined ? { startsAt: new Date(now + s.starts * DAY).toISOString() } : {}),
      ...(s.ends !== undefined ? { endsAt: new Date(now + s.ends * DAY).toISOString() } : {}),
      ...(s.wonder ? { wonder: s.wonder } : {}),
    })
    console.log(`added: ${s.kind} · "${headline}" on ${page.name}`)
  }
}

async function remove(db: Client) {
  const del = getHandler('group.post_delete')!
  for (const r of await existing(db)) {
    await del(resolveActionContext({ actingMemberId: r.founder }), { postId: r.id })
    console.log(`removed: "${r.headline}" from ${r.page}`)
  }
}

async function main() {
  const action = process.argv[2]
  if (!['list', 'add', 'remove'].includes(action ?? '')) throw new Error('usage: chat-test-posts.ts list|add|remove')
  const db = new Client({ connectionString: need('DATABASE_URL') })
  await db.connect()
  try {
    if (action === 'add') await add(db)
    if (action === 'remove') await remove(db)
    const now = await existing(db)
    console.log(`${now.length} test posts live:`)
    for (const r of now) console.log(`  "${r.headline}" on ${r.page}`)
  } finally {
    await db.end()
    await closePool?.()
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
