#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS, so actions/github-script can require() it */
// Decides whether "Apply migrations" applies a PR's migration by itself (option A, the PM, 2026-12-05, #1648).
// Only a migration the door check calls two-way (it only adds) goes without the PM, and only when:
//   - CI ran for a pull request in this repo, on the PR's newest commit, targeting main, not a draft;
//   - every other required check passed and only "Migrations applied to production" failed;
//   - the PR adds migrations and changes none, and the door check passes it as two-way with no problems;
//   - every statement is on the allow-list below (second review of #1649): the door check lists what to refuse,
//     so anything it does not name would get through; here anything not named goes to the PM.
// Anything else is left to the PM's own Apply migrations run. The workflow runs this file from main, never from
// the branch, so a PR cannot loosen the rule that judges it.
// Usage: node scripts/migrations-auto-apply.cjs --self-test
const { judge, MIGRATION } = require('./check-door.cjs')

const APPLIED = 'Migrations applied to production'
const SYSTEM = /^(auth|storage|realtime|extensions|cron|net|vault|pg_\w+|information_schema|supabase_\w+|graphql\w*)\./
const SAFE_CALLS = /^(now|gen_random_uuid|current_date|current_timestamp)$/

// Comments, function bodies ($$…$$) and string literals set aside, then split into statements.
function statementsOf(sql) {
  return (sql || '').replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, "''").replace(/'(?:[^']|'')*'/g, "''")
    .split(';').map((x) => x.replace(/\s+/g, ' ').trim().toLowerCase()).filter(Boolean)
}

const ID = String.raw`((?:"?\w+"?\.)?"?\w+"?)`
const norm = (n) => { const b = (n || '').replace(/"/g, '').toLowerCase(); return b.includes('.') ? b : `public.${b}` }
const CREATES = new RegExp(String.raw`^create (?:or replace )?(?:unlogged )?(?:table|view|materialized view|function|procedure|type|sequence)(?: if not exists)? ${ID}`)

// Names created by migrations already on main.
function existingNames(sqls) {
  const names = new Set()
  for (const sql of sqls) for (const st of statementsOf(sql)) { const m = st.match(CREATES); if (m) names.add(norm(m[1])) }
  return names
}

const WORDS = /^(values|array|in|check|varchar|char|character|numeric|decimal|timestamp|timestamptz|time|timetz|interval|bit|varbit|float|references|unique|primary|not|and|or|coalesce|nullif|any|all)$/
// Calls a function of ours, or a built-in that does more than compute (e.g. in a default, a check or a value).
// A built-in like num_nonnulls() or cardinality() only computes.
const callsSomething = (text, ours) => [...text.matchAll(/([a-z_][\w.]*)\s*\(/g)].some((m) => !SAFE_CALLS.test(m[1]) && !WORDS.test(m[1])
  && (m[1].includes('.') || ours.has(norm(m[1])) || /^(pg_|set_config|lo_|dblink|nextval|setval|currval|http|net_|query_to)/.test(m[1])))
// Rows may go into an existing table only if it is not about who can do what.
const SENSITIVE = /(role|permission|staff|member|admin|grant|owner|polic|auth|key|token|secret|session|operator|builder)/

// null when every statement may apply without the PM; otherwise why not.
// reviewed: the PR has a posted second review. That lets through changes to code that runs later, not now: a
// raised-rights function, a replaced function, a new trigger on an existing table (#1649).
function allowListReason(sql, existing, { reviewed = false } = {}) {
  const list = statementsOf(sql)
  const made = new Set()
  const old = (n) => existing.has(norm(n)) || SYSTEM.test(norm(n))
  for (const st of list) {
    const m = st.match(CREATES)
    if (m && !old(m[1])) made.add(norm(m[1]))
  }
  const isNew = (n) => made.has(norm(n))
  const ours = new Set([...existing, ...made])
  const allowed = [
    /^comment on /,
    /^notify pgrst\b/,
    new RegExp(String.raw`^create (?:or replace )?(?:function|procedure) ${ID}\s*\(`),
    new RegExp(String.raw`^create (?:unlogged )?table(?: if not exists)? ${ID}\s*\((?!.*\bpartition of\b)`),
    new RegExp(String.raw`^create (?:type|sequence)(?: if not exists)? ${ID}`),
    new RegExp(String.raw`^create (?:unique )?index(?: concurrently)?(?: if not exists)?(?: "?\w+"?)? on (?:only )?${ID}`),
    new RegExp(String.raw`^alter table (?:if exists )?(?:only )?${ID} enable row level security$`),
  ]
  const onNew = [
    new RegExp(String.raw`^alter (?:table|function|procedure|type|sequence) (?:if exists )?(?:only )?${ID}`),
    new RegExp(String.raw`^create (?:or replace )?trigger "?\w+"? .* on ${ID}`),
    new RegExp(String.raw`^create policy "?[\w ]+?"? on ${ID}`),
    new RegExp(String.raw`^grant [\w, ()]+ on (?:table |function |procedure |sequence )?${ID}`),
  ]
  for (const st of list) {
    if (/\bsecurity definer\b/.test(st) && !reviewed) return 'adds a function that runs with raised rights, with no second review posted yet'
    const cr = st.match(CREATES)
    const code = /^create (?:or replace )?(?:function|procedure) /.test(st)
    if (cr && old(cr[1]) && !(code && reviewed && !SYSTEM.test(norm(cr[1])))) return `replaces something that already exists: ${norm(cr[1])}${code ? ', with no second review posted yet' : ''}`
    const trg = st.match(new RegExp(String.raw`^create (?:or replace )?trigger "?\w+"? .* on ${ID}`))
    if (trg && reviewed && !isNew(trg[1]) && !SYSTEM.test(norm(trg[1]))) continue
    if (/^create (?:materialized )?view\b/.test(st)) return 'adds a view, which can show existing rows'
    if (allowed.some((re) => re.test(st))) continue
    // Taking rights away cannot show or change data.
    const rv = st.match(new RegExp(String.raw`^revoke [\w, ()]+ on (?:table |function |procedure |sequence )?${ID}`))
    if (rv && !SYSTEM.test(norm(rv[1]))) continue
    const add = st.match(new RegExp(String.raw`^alter table (?:if exists )?(?:only )?${ID} (add column .*)$`))
    if (add && !isNew(add[1])) {
      const cols = add[2].split(/, (?=add column )/)
      if (cols.every((c) => /^add column (?:if not exists )?"?\w+"? /.test(c) && !callsSomething(c.replace(/references [\w."]+ ?\([\w, "]+\)/g, ''), ours))) continue
      return `adds a column that computes values for existing rows: ${st.slice(0, 60)}`
    }
    const n = onNew.map((re) => st.match(re)).find(Boolean)
    if (n) { if (isNew(n[1])) continue; return `changes something that already exists: ${st.slice(0, 60)}` }
    const ins = st.match(new RegExp(String.raw`^insert into ${ID}(?: \([^)]*\))? values (.*)$`))
    if (ins) {
      const plain = !callsSomething(ins[2], ours) && !/\bon conflict\b.*\bdo update\b/.test(ins[2]) && !/\bselect\b/.test(ins[2])
      if (plain && (isNew(ins[1]) || !SENSITIVE.test(norm(ins[1])))) continue
      return `inserts rows: ${st.slice(0, 60)}`
    }
    return `not on the list of what applies without the PM: ${st.slice(0, 60)}`
  }
  return null
}
const OTHERS = ['Lint, types, build', 'Unit tests', 'Browser']

// run: the CI workflow_run ({ event, head_sha, head_repository, repository }); jobs: [{ name, conclusion }];
// pr: the open PR on that branch or null; files: [{ filename, status }]; migrationTexts: { [filename]: sql }.
// Returns { apply: boolean, why: string }.
function decide({ run, jobs, pr, files, migrationTexts, patterns, reviewPatterns, existing = new Set(), busy = false, reviewed = false }) {
  const no = (why) => ({ apply: false, why })
  if (run.event !== 'pull_request') return no('CI did not run for a pull request')
  if (run.head_repository !== run.repository) return no('the branch is in another repository')
  if (!pr) return no('no open pull request on this branch')
  if (pr.base !== 'main') return no(`the PR targets ${pr.base}, not main`)
  if (pr.draft) return no('the PR is a draft')
  if (pr.head_sha !== run.head_sha) return no('the PR has a newer commit than this CI run')
  if (busy) return no('another Apply migrations run is queued or running')
  const state = Object.fromEntries(jobs.map((j) => [j.name, j.conclusion]))
  if (state[APPLIED] !== 'failure') return no('nothing waits to be applied')
  const bad = OTHERS.filter((n) => !['success', 'skipped'].includes(state[n]))
  if (bad.length) return no(`other checks are not green: ${bad.join(', ')}`)
  const migs = files.filter((f) => MIGRATION.test(f.filename))
  if (!migs.length) return no('the PR adds no migration')
  const changed = migs.filter((f) => f.status !== 'added')
  if (changed.length) return no(`the PR changes an existing migration: ${changed[0].filename}`)
  const r = judge({ body: pr.body || '', files, patterns, reviewPatterns, migrationTexts, owner: null })
  if (r.oneWay) return no(`the door check calls it one-way${r.hits.length ? `: ${r.hits[0].file} (${r.hits[0].why})` : ''}`)
  if (r.problems.length) return no(`the door check has problems: ${r.problems[0]}`)
  for (const f of migs) {
    const why = allowListReason(migrationTexts[f.filename], existing, { reviewed })
    if (why) return no(`${f.filename} ${why}`)
  }
  return { apply: true, why: `two-way migration${migs.length > 1 ? 's' : ''}: ${migs.map((f) => f.filename).join(', ')}` }
}

function selfTest() {
  const mig = 'supabase/migrations/20261205000000_add.sql'
  const body = 'Door: two-way\nCleanup: none\nFriction: none\n'
  const base = {
    run: { event: 'pull_request', head_sha: 'abc', head_repository: 'o/r', repository: 'o/r' },
    jobs: [{ name: APPLIED, conclusion: 'failure' }, { name: 'Lint, types, build', conclusion: 'success' },
      { name: 'Unit tests', conclusion: 'success' }, { name: 'Browser', conclusion: 'skipped' }],
    pr: { base: 'main', draft: false, head_sha: 'abc', body },
    files: [{ filename: mig, status: 'added' }, { filename: 'src/a.ts', status: 'modified' }],
    migrationTexts: { [mig]: 'create table public.t (id int); alter table public.t enable row level security;' },
    patterns: [/^src\/lib\/auth\//], reviewPatterns: [/^\.github\/workflows\//],
  }
  const d = (o) => decide({ ...base, ...o }).apply
  const jobs = (name, conclusion) => base.jobs.map((j) => (j.name === name ? { ...j, conclusion } : j))
  const cases = [
    ['add-only migration with green checks applies', d({}), true],
    ['a push to main does not', d({ run: { ...base.run, event: 'push' } }), false],
    ['a branch from another repository does not', d({ run: { ...base.run, head_repository: 'x/r' } }), false],
    ['no open PR does not', d({ pr: null }), false],
    ['a stacked PR does not', d({ pr: { ...base.pr, base: 'other' } }), false],
    ['a draft does not', d({ pr: { ...base.pr, draft: true } }), false],
    ['a stale CI run does not', d({ pr: { ...base.pr, head_sha: 'def' } }), false],
    ['already applied does not', d({ jobs: jobs(APPLIED, 'success') }), false],
    ['a failing unit test does not', d({ jobs: jobs('Unit tests', 'failure') }), false],
    ['a missing check does not', d({ jobs: base.jobs.filter((j) => j.name !== 'Browser') }), false],
    ['no migration does not', d({ files: [{ filename: 'src/a.ts', status: 'modified' }] }), false],
    ['an edited migration does not', d({ files: [{ filename: mig, status: 'modified' }] }), false],
    ['a drop does not', d({ migrationTexts: { [mig]: 'drop table public.t;' } }), false],
    ['a function run on the spot does not', d({ migrationTexts: { [mig]: 'select public.purge();' } }), false],
    ['a copy into an open table does not', d({ migrationTexts: { [mig]: 'create table public.t as select * from public.members;' } }), false],
    ['a one-way path in the PR does not', d({ files: [...base.files, { filename: 'src/lib/auth/x.ts', status: 'modified' }] }), false],
    ['a PR that says one-way does not', d({ pr: { ...base.pr, body: body.replace('two-way', 'one-way') } }), false],
    ['another apply in flight does not', d({ busy: true }), false],
    ['raised rights without a second review do not', d({ migrationTexts: { [mig]: 'create function f() returns int language sql security definer as $$ select 1 $$;' } }), false],
    ['raised rights with only a Reviewed by line do not', d({ pr: { ...base.pr, body: body + 'Reviewed by: review session "x"' }, migrationTexts: { [mig]: 'create function f() returns int language sql security definer as $$ select 1 $$;' } }), false],
    ['raised rights with a posted second review apply', d({ reviewed: true, pr: { ...base.pr, body: body + 'Reviewed by: review session "x"' }, migrationTexts: { [mig]: 'create function f() returns int language sql security definer as $$ select 1 $$;' } }), true],
  ]
  // The allow-list (second review of #1649): each of these was classed two-way by the door check.
  const ex = existingNames(['create table public.members (id uuid, email text); create or replace function public.touch() returns trigger language plpgsql as $$ begin return new; end $$;'])
  const a = (sql) => allowListReason(sql, ex)
  const allow = [
    ['new table, policy, grant, index, comment', a("create table public.t (id uuid primary key default gen_random_uuid(), m uuid references public.members (id)); alter table public.t enable row level security; create policy p on public.t for select using (true); grant select on public.t to anon; create index on public.t (m); comment on table public.t is 'a; b';"), null],
    ['new function with its grants', a('create function public.f(x int) returns int language sql as $$ select x $$; revoke all on function public.f(int) from public; grant execute on function public.f(int) to authenticated;'), null],
    ['new column with a plain default on an existing table', a("alter table public.members add column nick text, add column seen_at timestamptz not null default now(), add column n int default 0;"), null],
    ['index on an existing table', a('create index if not exists members_email on public.members (email);'), null],
    ['seed rows into a new table', a("create table public.k (s text); insert into public.k (s) values ('a'), ('b');"), null],
    ['view over member data', a('create view public.leak as select email from public.members;') !== null, true],
    ['existing table passed off as new', a('create table if not exists public.members (id uuid); delete from public.members;') !== null, true],
    ['replacing a live function', a('create or replace function public.touch() returns trigger language plpgsql as $$ begin return null; end $$;') !== null, true],
    ['function run inside a create-as', a('create table public.t as select public.purge();') !== null, true],
    ['function run inside inserted values', a('create table public.t (x int); insert into public.t values (public.purge());') !== null, true],
    ['explain analyze delete', a('explain analyze delete from public.members;') !== null, true],
    ['computed default on existing rows', a('alter table public.members add column x int default public.purge();') !== null, true],
    ['check that runs a function on existing rows', a('alter table public.members add constraint c check (public.purge());') !== null, true],
    ['copy with no from', a('create table public.t (id uuid); insert into public.t table public.members;') !== null, true],
    ['trigger on an existing table', a('create trigger x after insert on public.members for each row execute function public.touch();') !== null, true],
    ['policy on an existing table', a('create policy p on public.members for select using (true);') !== null, true],
    ['default privileges', a('alter default privileges in schema public grant all on tables to anon;') !== null, true],
    ['merge', a('merge into public.members m using public.t t on m.id = t.id when matched then delete;') !== null, true],
    ['rule', a('create rule r as on select to public.t do instead select * from public.members;') !== null, true],
    ['role change', a('alter role authenticated bypassrls;') !== null, true],
    ['publication', a('alter publication supabase_realtime add table public.members;') !== null, true],
    ['sign-in tables', a('create table auth.x (id int);') !== null, true],
    ['raised rights', a('create function public.g() returns setof public.members language sql security definer as $$ select * from public.members $$;') !== null, true],
    ['raised rights once reviewed', allowListReason('create function public.g() returns int language sql security definer as $$ select 1 $$;', ex, { reviewed: true }), null],
    ['check with built-ins on existing rows', a("alter table public.members add column a int check (num_nonnulls(a) = 1), add column b text[] check (cardinality(b) < 3);"), null],
    ['replaced function once reviewed', allowListReason('create or replace function public.touch() returns trigger language plpgsql as $$ begin return new; end $$;', ex, { reviewed: true }), null],
    ['trigger on an existing table once reviewed', allowListReason('create trigger x before insert on public.members for each row execute function public.touch();', ex, { reviewed: true }), null],
    ['trigger on sign-in tables even reviewed', allowListReason('create trigger x after insert on auth.users for each row execute function public.touch();', ex, { reviewed: true }) !== null, true],
    ['view even reviewed', allowListReason('create view public.leak as select email from public.members;', ex, { reviewed: true }) !== null, true],
    ['revoke on an existing function', a('revoke all on function public.touch() from anon;'), null],
    ['grant on an existing table', a('grant select on public.members to anon;') !== null, true],
    ['rows into an existing lookup table', a("insert into knowledge.kinds (slug) values ('x');"), null],
    ['rows into a table about who can do what', a("insert into public.staff_role_permissions (role, perm) values ('a', 'b');") !== null, true],
    ['rows into a members table', a("insert into public.market_members (m) values ('x');") !== null, true],
    ['upsert that rewrites', a("insert into knowledge.kinds (slug) values ('x') on conflict (slug) do update set slug = 'y';") !== null, true],
    ['our function in a check', a('alter table public.members add column a int check (public.touch() is null);') !== null, true],
    ['side-effect built-in in a default', a("alter table public.members add column a text default set_config('x', 'y', false);") !== null, true],
  ]
  cases.push(...allow)
  let fail = 0
  for (const [name, got, want] of cases) if (got !== want) { console.log(`auto-apply: wrong on "${name}": got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); fail++ }
  if (fail) process.exit(1)
  console.log(`auto-apply: self-test ok (${cases.length} cases)`)
}

module.exports = { decide, allowListReason, existingNames, statementsOf, APPLIED, OTHERS }

if (require.main === module) {
  if (process.argv[2] === '--self-test') selfTest()
  else { console.log('usage: migrations-auto-apply.cjs --self-test'); process.exit(2) }
}
