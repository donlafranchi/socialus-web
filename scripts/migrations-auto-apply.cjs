#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS, so actions/github-script can require() it */
// Decides whether "Apply migrations" applies a PR's migration by itself (option A, the PM, 2026-12-05, #1648).
// Only a migration the door check calls two-way (it only adds) goes without the PM, and only when:
//   - CI ran for a pull request in this repo, on the PR's newest commit, targeting main, not a draft;
//   - every other required check passed and only "Migrations applied to production" failed;
//   - the PR adds migrations and changes none, and the door check passes it as two-way with no problems.
// Anything else is left to the PM's own Apply migrations run. The workflow runs this file from main, never from
// the branch, so a PR cannot loosen the rule that judges it.
// Usage: node scripts/migrations-auto-apply.cjs --self-test
const { judge, MIGRATION } = require('./check-door.cjs')

const APPLIED = 'Migrations applied to production'
const OTHERS = ['Lint, types, build', 'Unit tests', 'Browser']

// run: the CI workflow_run ({ event, head_sha, head_repository, repository }); jobs: [{ name, conclusion }];
// pr: the open PR on that branch or null; files: [{ filename, status }]; migrationTexts: { [filename]: sql }.
// Returns { apply: boolean, why: string }.
function decide({ run, jobs, pr, files, migrationTexts, patterns, reviewPatterns }) {
  const no = (why) => ({ apply: false, why })
  if (run.event !== 'pull_request') return no('CI did not run for a pull request')
  if (run.head_repository !== run.repository) return no('the branch is in another repository')
  if (!pr) return no('no open pull request on this branch')
  if (pr.base !== 'main') return no(`the PR targets ${pr.base}, not main`)
  if (pr.draft) return no('the PR is a draft')
  if (pr.head_sha !== run.head_sha) return no('the PR has a newer commit than this CI run')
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
    ['raised rights without a second review do not', d({ migrationTexts: { [mig]: 'create function f() returns int language sql security definer as $$ select 1 $$;' } }), false],
    ['raised rights with a second review apply', d({ pr: { ...base.pr, body: body + 'Reviewed by: review session "x"' }, migrationTexts: { [mig]: 'create function f() returns int language sql security definer as $$ select 1 $$;' } }), true],
  ]
  let fail = 0
  for (const [name, got, want] of cases) if (got !== want) { console.log(`auto-apply: wrong on "${name}": got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); fail++ }
  if (fail) process.exit(1)
  console.log(`auto-apply: self-test ok (${cases.length} cases)`)
}

module.exports = { decide, APPLIED, OTHERS }

if (require.main === module) {
  if (process.argv[2] === '--self-test') selfTest()
  else { console.log('usage: migrations-auto-apply.cjs --self-test'); process.exit(2) }
}
