#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS, so actions/github-script can require() it */
// The door check (factory practices, the PM, 2026-12-04; after Kent C. Dodds' "Closing the agentic loop").
// Every PR says which kind of door it is:
//   two-way   easy to undo (a revert puts it back). Agents merge it themselves once the checks are green.
//   one-way   hard to undo: sign-in and security, secrets, money, data migrations that change or remove what exists,
//             destructive changes. Never merged until the PM approves it.
// Tuned 2026-12-04 (the PM, "A"):
//   - Approval is asked again only when commits after it touch one-way files, not on every push.
//   - A data migration that only adds (new tables, columns, indexes, rows) is two-way; one that drops, renames,
//     rewrites data, edits an existing migration or changes who can see what is one-way. The PM's own successful
//     run of the "Apply migrations" workflow on the branch counts as his approval for its migrations.
//   - CI and deploy files are two-way but need a second review: a `Reviewed by:` line naming a session that did not
//     write the change (.github/second-review-paths.txt).
//   - The PM's "approve it" in chat counts: the agent quotes it on the PR and adds `pm-approved` (agent instructions).
// Paths in .github/one-way-paths.txt are one-way whatever the PR says; the list is a floor, not the whole rule.
// Every PR also carries `Cleanup:` (none | done | #issue) and `Friction:` (none | #issue[, #issue]) lines;
// `owner/repo#123` works for an issue in another repo.
// LIMIT, stated plainly (same as socialus-ops pm-approved-guard): agents act with the owner's token, so a label an agent
// adds, or a workflow run an agent starts, reads as the owner's. This is a tripwire and an audit trail; a separate
// agent identity is the real lock.
// Vendored: socialus-ops is the home; socialus-web and socialus-plan carry identical copies.
// Usage: node scripts/check-door.cjs --self-test
const fs = require('fs')

const strip = (body) => (body || '').replace(/<!--[\s\S]*?-->/g, '')
const LINE = (name) => new RegExp(`^[\\s>*_-]*${name}:[*_\\s]*(.*)$`, 'i')

function lineValues(body, name) {
  return strip(body).split(/\r?\n/).map((l) => l.match(LINE(name))).filter(Boolean).map((m) => m[1].replace(/[*_`]/g, '').trim())
}

// 'two-way' | 'one-way' | null (missing) | 'both' (ambiguous)
function door(body) {
  const vals = lineValues(body, 'Door').map((v) => v.toLowerCase())
  const named = new Set()
  for (const v of vals) {
    const two = /^two[- ]way\b/.test(v)
    const one = /^one[- ]way\b/.test(v)
    if (two && !/one[- ]way/.test(v)) named.add('two-way')
    else if (one && !/two[- ]way/.test(v)) named.add('one-way')
    else if (one || two) named.add('both')
  }
  if (named.has('both') || named.size > 1) return 'both'
  return named.size ? [...named][0] : null
}

function lineProblem(body, name, ok, hint) {
  const vals = lineValues(body, name)
  if (!vals.length) return `missing \`${name}:\` line (${hint})`
  return vals.some((v) => ok.test(v) && !v.includes('|')) ? null : `\`${name}:\` must be ${hint}`
}

const REF = String.raw`(?:[\w.-]+\/[\w.-]+)?#\d+`
const CLEANUP_OK = new RegExp(String.raw`^(none|done|(deferred|needed)?[\s:(]*${REF}\)?)(\b|$)`, 'i')
const FRICTION_OK = new RegExp(String.raw`^(none\b|${REF}(\s*,\s*${REF})*)`, 'i')
// A real second reviewer: anything but empty, "none…" or the template's placeholder.
const REVIEWED_OK = /^(?!none\b)(?!pending\b)(?!tbd\b)(?!<)\S/i

// One regular expression per line; `#` starts a comment.
function parsePatterns(text) {
  return text.split(/\r?\n/).map((l) => l.replace(/(^|\s+)#.*$/, '').trim()).filter(Boolean).map((l) => new RegExp(l))
}

function readPatterns(file) {
  return fs.existsSync(file) ? parsePatterns(fs.readFileSync(file, 'utf8')) : []
}

const MIGRATION = /^supabase\/migrations\/.+\.sql$/

// What makes a migration one-way: it removes, renames or rewrites what exists, or widens who can see or do what on
// something that already exists. The same statements on a table or function the file itself creates are add-only.
// Read statement by statement, with comments and function bodies ($$…$$) set aside: a body runs later, as code.
const NAME = String.raw`((?:"?[\w]+"?\.)?"?[\w]+"?)`
const bare = (n) => (n || '').replace(/"/g, '').replace(/^public\./, '').toLowerCase()

function statements(sql) {
  const text = (sql || '').replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ')
  const doBlock = /(^|;)\s*do\s+(\$\w*\$|')/i.test(text)
  const flat = text.replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, "''")
  return { doBlock, list: flat.split(';').map((x) => x.replace(/\s+/g, ' ').trim().toLowerCase()).filter(Boolean) }
}

function migrationReason(sql) {
  const { doBlock, list } = statements(sql)
  if (doBlock) return 'runs a script that can change existing data'
  const made = new Set()
  const constraints = new Set()
  const grab = (re, set) => { for (const st of list) { const m = st.match(re); if (m) set.add(bare(m[m.length - 1])) } }
  grab(new RegExp(String.raw`^create (?:or replace )?(?:unlogged )?(?:table|view|materialized view|function|type|sequence)(?: if not exists)? ${NAME}`), made)
  for (const st of list) for (const m of st.matchAll(/add constraint "?(\w+)"?/g)) constraints.add(m[1])
  const isNew = (n) => made.has(bare(n))
  const locked = new Set()
  grab(new RegExp(String.raw`^alter table (?:if exists )?(?:only )?${NAME} enable row level security`), locked)
  // Reads rows from a table this file did not create (a table, not a function such as unnest(...)).
  const readsExisting = (st) => [...st.matchAll(new RegExp(String.raw`\b(?:from|join) ${NAME}(?!\s*\()`, 'g'))].some((m) => !isNew(m[1]))
  const rules = [
    [/^(?:alter|update|delete from|insert into|truncate|drop \w+(?: if exists)?|grant .* on|create (?:or replace )?trigger .* on|(?:create|alter) policy .* on) (?:table )?(?:only )?"?auth"?\./, () => true, 'changes sign-in tables'],
    [/^truncate\b/, () => true, 'empties a table'],
    [new RegExp(String.raw`^delete from ${NAME}`), (m) => !isNew(m[1]), 'deletes rows'],
    [new RegExp(String.raw`^update (?:only )?${NAME} set\b`), (m) => !isNew(m[1]), 'rewrites rows'],
    [/\brename\b/, () => true, 'renames something'],
    [/^drop (table|schema|view|materialized view|type|extension|sequence|role)\b/, () => true, 'drops something'],
    [new RegExp(String.raw`^drop (?:function|trigger|index)(?: if exists)? ${NAME}`), (m) => !isNew(m[1]), 'drops something'],
    [new RegExp(String.raw`^drop policy(?: if exists)? "?[\w ]+?"? on ${NAME}`), (m) => !isNew(m[1]), 'changes who can see or do what'],
    [/\bdrop column\b/, () => true, 'drops a column'],
    [/\bdrop constraint(?: if exists)? "?(\w+)"?/, (m) => !constraints.has(m[1]), 'drops a rule on the data'],
    [/\balter column\b.*\b(type|drop)\b/, () => true, 'changes a column'],
    [new RegExp(String.raw`^(?:create|alter) policy "?[\w ]+?"? on ${NAME}`), (m) => !isNew(m[1]), 'changes who can see or do what'],
    [new RegExp(String.raw`^grant .* on (?:table |function |all tables in schema |schema )?${NAME}`), (m) => !isNew(m[1]), 'widens who can see or do what'],
    [/\bdisable row level security\b/, () => true, 'turns off row-level security'],
    // Copies existing rows into a new table: one-way unless the same file turns on row-level security for it
    // (the PM, 2026-12-05, #1648).
    [new RegExp(String.raw`^create (?:unlogged )?table(?: if not exists)? ${NAME}.* as (?:select|with|table|values)\b`), (m, st) => readsExisting(st) && !locked.has(bare(m[1])), 'copies existing data into a table without row-level security'],
    [new RegExp(String.raw`^insert into ${NAME}.*\bselect\b`), (m, st) => isNew(m[1]) && readsExisting(st) && !locked.has(bare(m[1])), 'copies existing data into a table without row-level security'],
    [/^select\b.*\binto (?!strict\b)/, () => true, 'copies existing data into a new table'],
    [/^copy\b/, () => true, 'loads or copies data in bulk'],
    // Runs a function on the spot: its body is set aside above, so calling it here could change anything
    // (the PM, 2026-12-05, #1648).
    [/^(?:select|perform|call|execute)\b/, () => true, 'runs a function on the spot'],
    [/^with\b/, () => true, 'runs a query that can change existing data'],
  ]
  for (const st of list) {
    for (const [re, applies, why] of rules) {
      const m = st.match(re)
      if (m && applies(m, st)) return why
    }
  }
  return null
}

// Add-only, but worth a second pair of eyes: a function that runs with raised rights can show member data past
// row-level security. It does not wait for the PM; it needs a `Reviewed by:` second session.
function migrationReview(sql) {
  return /\bsecurity definer\b/i.test(sql || '') ? 'adds a function that runs with raised rights' : null
}

// files: [{ filename, status }] (status from the GitHub API: added | modified | removed | renamed | …).
// migrationTexts: { [filename]: sql } for added migrations. Returns { oneWay: [{ file, why, migration }], review: [file] }.
function classify(files, patterns, reviewPatterns = [], migrationTexts = {}) {
  const oneWay = []
  const review = []
  for (const f of files) {
    const name = f.filename
    if (MIGRATION.test(name)) {
      if (f.status !== 'added') oneWay.push({ file: name, why: 'changes or removes a migration that may already be applied', migration: true })
      else {
        const why = migrationReason(migrationTexts[name])
        if (why) oneWay.push({ file: name, why: `migration ${why}`, migration: true })
        else if (migrationReview(migrationTexts[name])) review.push(name)
      }
      continue
    }
    if (patterns.some((p) => p.test(name))) oneWay.push({ file: name, why: 'one-way path', migration: false })
    else if (reviewPatterns.some((p) => p.test(name))) review.push(name)
  }
  return { oneWay, review }
}

// Last pm-approved label by the owner still standing: { at } or null.
function lastLabel(events, owner) {
  let last = null
  for (const e of events) {
    if (e.label?.name !== 'pm-approved') continue
    if (e.event === 'labeled') last = e.actor?.login === owner ? { at: e.created_at } : last
    else if (e.event === 'unlabeled') last = null
  }
  return last
}

// commits: [{ at, files: [filename] }]. True when a commit after `at` touches one of `watched`.
function touchedSince(at, commits, watched) {
  const w = new Set(watched)
  return commits.some((c) => new Date(c.at) > new Date(at) && c.files.some((f) => w.has(f)))
}

// Returns { door, oneWay, hits, review, problems, waiting } — problems are the agent's to fix; waiting is the PM's.
function judge({ body, files, patterns, reviewPatterns = [], migrationTexts = {}, events = [], owner, commits = [], applyRuns = [] }) {
  const problems = []
  const fileObjs = files.map((f) => (typeof f === 'string' ? { filename: f, status: 'modified' } : f))
  const d = door(body)
  if (d === null) problems.push('missing `Door:` line (`Door: two-way` or `Door: one-way`)')
  if (d === 'both') problems.push('`Door:` must name exactly one of `two-way` or `one-way`')
  const { oneWay: hits, review } = classify(fileObjs, patterns, reviewPatterns, migrationTexts)
  if (d === 'two-way' && hits.length) {
    const list = hits.slice(0, 5).map((h) => `${h.file} (${h.why})`).join(', ')
    problems.push(`says two-way but is one-way: ${list}${hits.length > 5 ? ` and ${hits.length - 5} more` : ''}. Change the line to \`Door: one-way\``)
  }
  const c = lineProblem(body, 'Cleanup', CLEANUP_OK, '`none`, `done` or `#issue` for cleanup left for later')
  if (c) problems.push(c)
  const f = lineProblem(body, 'Friction', FRICTION_OK, '`none` or the friction issues filed, e.g. `#123, #124`')
  if (f) problems.push(f)
  if (review.length) {
    const r = lineProblem(body, 'Reviewed by', REVIEWED_OK, 'a second session that did not write the change, because it touches CI or deploy files')
    if (r) problems.push(`${r} (${review.slice(0, 3).join(', ')})`)
  }
  const oneWay = d === 'one-way' || hits.length > 0
  let waiting = null
  if (oneWay) {
    const label = lastLabel(events, owner)
    const labelOk = label && !touchedSince(label.at, commits, hits.map((h) => h.file))
    // The PM's own successful apply of this branch's migrations approves them (not the other one-way files).
    const migrations = hits.filter((h) => h.migration).map((h) => h.file)
    const others = hits.filter((h) => !h.migration)
    const applies = applyRuns.filter((r) => r.by === owner && r.ok).sort((a, b) => new Date(b.at) - new Date(a.at))
    const applyOk = migrations.length > 0 && applies.length > 0 && !touchedSince(applies[0].at, commits, migrations)
    const declaredOnly = hits.length === 0
    if (labelOk) waiting = null
    else if (applyOk && others.length === 0 && !declaredOnly) waiting = null
    else if (label) waiting = '`pm-approved` came before new changes to one-way files; the PM approves again'
    else if (migrations.length && others.length === 0) waiting = 'no approval yet: the PM applies the migration (Apply migrations) or adds `pm-approved`'
    else waiting = 'no `pm-approved` from the PM yet'
  }
  return { door: d, oneWay, hits, review, problems, waiting }
}

function selfTest() {
  const pats = [/^src\/lib\/auth\//, /^scripts\/check-door\.cjs$/]
  const rev = [/^\.github\/workflows\//]
  const ok = 'Door: two-way\nCleanup: none\nFriction: none\n'
  const one = ok.replace('two-way', 'one-way')
  const ev = (event, login, at) => ({ event, label: { name: 'pm-approved' }, actor: { login }, created_at: at })
  const A = (filename) => ({ filename, status: 'added' })
  const M = (filename) => ({ filename, status: 'modified' })
  const mig = 'supabase/migrations/2026_add.sql'
  const T0 = '2026-01-01T00:00:00Z', T1 = '2026-01-02T00:00:00Z', T2 = '2026-01-03T00:00:00Z'
  const j = (o) => judge({ patterns: pats, reviewPatterns: rev, owner: 'o', ...o })
  const cases = [
    // lines
    ['good two-way', j({ body: ok, files: [M('src/a.ts')] }).problems.length, 0],
    ['bold markdown door', door('**Door:** one-way'), 'one-way'],
    ['template comment is not a door', door('<!-- Door: two-way -->'), null],
    ['unpicked template choice', door('Door: two-way | one-way'), 'both'],
    ['missing door', j({ body: 'Cleanup: none\nFriction: none', files: [] }).problems.length, 1],
    ['missing cleanup and friction', j({ body: 'Door: two-way', files: [] }).problems.length, 2],
    ['bad cleanup value', j({ body: 'Door: two-way\nCleanup: later\nFriction: none', files: [] }).problems.length, 1],
    ['template choices left unpicked', j({ body: 'Door: two-way\nCleanup: none | done | #issue\nFriction: none | #issue', files: [] }).problems.length, 2],
    ['cleanup deferred to an issue', j({ body: 'Door: two-way\nCleanup: deferred #12\nFriction: none', files: [] }).problems.length, 0],
    ['friction in another repo', j({ body: 'Door: two-way\nCleanup: done\nFriction: donlafranchi/socialus-ops#206, #4', files: [] }).problems.length, 0],
    ['bad friction value', j({ body: 'Door: two-way\nCleanup: done\nFriction: some', files: [] }).problems.length, 1],
    // migrations
    ['add-only migration is two-way', j({ body: ok, files: [A(mig)], migrationTexts: { [mig]: 'create table t (id int); alter table u add column x int; create index on t(id); -- drop table old' } }).oneWay, false],
    ['update trigger is not a data rewrite', migrationReason('create trigger x before update on t for each row execute function f();'), null],
    ['drop is one-way', j({ body: ok, files: [A(mig)], migrationTexts: { [mig]: 'drop table t;' } }).problems.length, 1],
    ['row rewrite is one-way', migrationReason('update public.items set kind = 1;'), 'rewrites rows'],
    ['backfill of a table made in the same file is add-only', migrationReason('create table public.t (id int); update public.t set id = 1;'), null],
    ['revoke is a tightening, not one-way', migrationReason('revoke all on public.groups from anon;'), null],
    ['revoke truncate is not truncate', migrationReason('revoke insert, update, delete, truncate on all tables in schema public from anon;'), null],
    ['grant on a new table is add-only', migrationReason('create table t (id int); alter table t enable row level security; grant select on t to anon; create policy p on t for select using (true);'), null],
    ['grant on an existing table widens access', migrationReason('grant select (claimed_at) on public.groups to anon;'), 'widens who can see or do what'],
    ['a function body is not run by the migration', migrationReason('create function f() returns void language sql as $$ delete from public.x; $$; grant execute on function f() to anon;'), null],
    ['constraint swapped for a wider one is add-only', migrationReason('alter table t drop constraint t_kind_check, add constraint t_kind_check check (kind in (1,2));'), null],
    ['constraint dropped for good is one-way', migrationReason('alter table t drop constraint t_kind_check;'), 'drops a rule on the data'],
    ['raised-rights function is add-only', migrationReason('create function f() returns int language sql security definer as $$ select 1 $$;'), null],
    ['raised-rights function needs a second reviewer', j({ body: ok, files: [A(mig)], migrationTexts: { [mig]: 'create function f() returns int language sql security definer as $$ select 1 $$;' } }).problems.length, 1],
    ['policy that calls auth.uid() is not a sign-in change', migrationReason('create table t (id uuid); create policy p on t for select using (id = auth.uid());'), null],
    ['changing sign-in tables is one-way', migrationReason('alter table auth.users add column x int;'), 'changes sign-in tables'],
    ['a do block is one-way', migrationReason('do $$ begin update x set a = 1; end $$;'), 'runs a script that can change existing data'],
    ['policy change is one-way', migrationReason('create policy p on t for select using (true);'), 'changes who can see or do what'],
    // #1648: the two gaps the PM agreed to close on 2026-12-05
    ['calling a function on the spot is one-way', migrationReason('create function f() returns void language sql as $$ delete from public.x; $$; select f();'), 'runs a function on the spot'],
    ['call of a procedure is one-way', migrationReason('call public.purge();'), 'runs a function on the spot'],
    ['copy of member data into an open new table is one-way', migrationReason('create table public.t as select * from public.members;'), 'copies existing data into a table without row-level security'],
    ['insert-select from an existing table into an open new table is one-way', migrationReason('create table public.t (id uuid); insert into public.t select id from public.members;'), 'copies existing data into a table without row-level security'],
    ['select into a new table is one-way', migrationReason('select * into public.t from public.members;'), 'copies existing data into a new table'],
    ['a with-query is one-way', migrationReason('with x as (select id from public.a) delete from public.b using x where b.id = x.id;'), 'runs a query that can change existing data'],
    ['bulk copy is one-way', migrationReason("copy public.t from '/tmp/x.csv';"), 'loads or copies data in bulk'],
    ['copy into a locked-down new table is add-only', migrationReason('create table public.t (id uuid); alter table public.t enable row level security; insert into public.t (id) select id from public.counties;'), null],
    ['new-table backfill from a function is add-only', migrationReason('create table public.t (x int); alter table public.t enable row level security; insert into public.t select g from generate_series(1, 3) g;'), null],
    ['seed rows into a new open table are add-only', migrationReason("create table public.t (x int); insert into public.t (x) values (1), (2);"), null],
    ['insert-select into an existing table stays as before', migrationReason('insert into public.market_members (m) select id from public.markets;'), null],
    ['editing an applied migration is one-way', j({ body: one, files: [M(mig)] }).oneWay, true],
    ['PM apply approves a destructive migration', j({ body: one, files: [A(mig)], migrationTexts: { [mig]: 'drop table t;' }, applyRuns: [{ by: 'o', ok: true, at: T1 }], commits: [{ at: T0, files: [mig] }] }).waiting, null],
    ['apply by someone else does not', j({ body: one, files: [A(mig)], migrationTexts: { [mig]: 'drop table t;' }, applyRuns: [{ by: 'bot', ok: true, at: T1 }] }).waiting !== null, true],
    ['apply goes stale when the migration changes after it', j({ body: one, files: [A(mig)], migrationTexts: { [mig]: 'drop table t;' }, applyRuns: [{ by: 'o', ok: true, at: T1 }], commits: [{ at: T2, files: [mig] }] }).waiting !== null, true],
    ['apply does not approve sign-in files', j({ body: one, files: [A(mig), M('src/lib/auth/x.ts')], migrationTexts: { [mig]: 'drop table t;' }, applyRuns: [{ by: 'o', ok: true, at: T1 }] }).waiting !== null, true],
    // label approval and staleness
    ['one-way unapproved waits', j({ body: one, files: [M('src/lib/auth/x.ts')] }).waiting !== null, true],
    ['label approves', j({ body: one, files: [M('src/lib/auth/x.ts')], events: [ev('labeled', 'o', T1)], commits: [{ at: T0, files: ['src/lib/auth/x.ts'] }] }).waiting, null],
    ['later push to a two-way file keeps the approval', j({ body: one, files: [M('src/lib/auth/x.ts'), M('src/a.ts')], events: [ev('labeled', 'o', T1)], commits: [{ at: T0, files: ['src/lib/auth/x.ts'] }, { at: T2, files: ['src/a.ts'] }] }).waiting, null],
    ['later push to a one-way file asks again', j({ body: one, files: [M('src/lib/auth/x.ts')], events: [ev('labeled', 'o', T1)], commits: [{ at: T2, files: ['src/lib/auth/x.ts'] }] }).waiting !== null, true],
    ['label by someone else does not count', j({ body: one, files: [M('src/lib/auth/x.ts')], events: [ev('labeled', 'bot', T1)] }).waiting !== null, true],
    ['label removed', j({ body: one, files: [M('src/lib/auth/x.ts')], events: [ev('labeled', 'o', T1), ev('unlabeled', 'o', T2)] }).waiting !== null, true],
    ['declared one-way with no one-way files needs the label', j({ body: one, files: [M('src/a.ts')] }).waiting !== null, true],
    ['two-way touching a one-way path', j({ body: ok, files: [M('src/lib/auth/x.ts')] }).problems.length, 1],
    // second review for CI and deploy files
    ['CI file needs a second reviewer', j({ body: ok, files: [M('.github/workflows/ci.yml')] }).problems.length, 1],
    ['"none" is not a second reviewer', j({ body: ok + 'Reviewed by: none: CI only', files: [M('.github/workflows/ci.yml')] }).problems.length, 1],
    ['"pending" is not a second reviewer', j({ body: ok + 'Reviewed by: pending, a session will review', files: [M('.github/workflows/ci.yml')] }).problems.length, 1],
    ['placeholder is not a second reviewer', j({ body: ok + 'Reviewed by: <a second session>', files: [M('.github/workflows/ci.yml')] }).problems.length, 1],
    ['named second reviewer passes, two-way', JSON.stringify((({ problems, oneWay }) => [problems.length, oneWay])(j({ body: ok + 'Reviewed by: review session "CI review"', files: [M('.github/workflows/ci.yml')] }))), '[0,false]'],
    // pattern files
    ['patterns file: comments ignored', parsePatterns('# header\n^src/lib/auth/   # sign-in\n\n^src/x/').length, 2],
  ]
  let fail = 0
  for (const [name, got, want] of cases) if (got !== want) { console.log(`check-door: wrong on "${name}": got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); fail++ }
  if (fail) process.exit(1)
  console.log(`check-door: self-test ok (${cases.length} cases)`)
}

module.exports = { door, judge, classify, migrationReason, migrationReview, parsePatterns, readPatterns, lastLabel, touchedSince, MIGRATION }

if (require.main === module) {
  if (process.argv[2] === '--self-test') selfTest()
  else { console.log('usage: check-door.cjs --self-test'); process.exit(2) }
}
