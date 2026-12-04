#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS, so actions/github-script can require() it */
// The door check (factory practices, the PM's ask of 2026-12-04; after Kent C. Dodds' "Closing the agentic loop").
// Every PR says which kind of door it is:
//   two-way   easy to undo (a revert puts it back). Agents merge it themselves once the checks are green.
//   one-way   hard to undo: schema and migrations, deleting data, sign-in and security, money, legal pages, public
//             links people have shared, and the merge rules and agent instructions themselves. Never merged until the
//             repo owner adds `pm-approved` after the last commit.
// Paths listed in .github/one-way-paths.txt are one-way whatever the PR says; the list is a floor, not the whole rule.
// Every PR also carries `Cleanup:` (none | done | #issue) and `Friction:` (none | #issue[, #issue]) lines.
// LIMIT, stated plainly (same as socialus-ops pm-approved-guard): agents act with the owner's token, so a label an agent
// adds reads as the owner's. This is a tripwire and an audit trail; a separate agent identity is the real lock.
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

const CLEANUP_OK = /^(none|done|(deferred|needed)?[\s:(]*#\d+\)?)\b/i
const FRICTION_OK = /^(none\b|#\d+(\s*,\s*#\d+)*)/i

// One regular expression per line; `#` starts a comment.
function parsePatterns(text) {
  return text.split(/\r?\n/).map((l) => l.replace(/(^|\s+)#.*$/, '').trim()).filter(Boolean).map((l) => new RegExp(l))
}

function readPatterns(file) {
  return fs.existsSync(file) ? parsePatterns(fs.readFileSync(file, 'utf8')) : []
}

function oneWayHits(files, patterns) {
  return files.filter((f) => patterns.some((p) => p.test(f)))
}

// events: issue events, oldest first. Returns null when approved, else the reason. (Copied from pm-approved-guard.cjs.)
function approvalProblem(events, owner, lastCommitAt) {
  let last = null
  for (const e of events) {
    if (e.label?.name !== 'pm-approved') continue
    if (e.event === 'labeled') last = e
    else if (e.event === 'unlabeled') last = null
  }
  if (!last) return 'no `pm-approved` label from the PM yet'
  if (last.actor?.login !== owner) return `\`pm-approved\` was applied by ${last.actor?.login}, not the repo owner`
  if (new Date(last.created_at) < new Date(lastCommitAt)) return '`pm-approved` was applied before the last commit; the PM re-approves what changed'
  return null
}

// Returns { door, oneWay, hits, problems, waiting } — problems are the agent's to fix; waiting is the PM's approval.
function judge({ body, files, patterns, events = [], owner, lastCommitAt }) {
  const problems = []
  const d = door(body)
  if (d === null) problems.push('missing `Door:` line (`Door: two-way` or `Door: one-way`)')
  if (d === 'both') problems.push('`Door:` must name exactly one of `two-way` or `one-way`')
  const hits = oneWayHits(files, patterns)
  if (d === 'two-way' && hits.length) {
    problems.push(`says two-way but touches one-way paths: ${hits.slice(0, 5).join(', ')}${hits.length > 5 ? ` and ${hits.length - 5} more` : ''}. Change the line to \`Door: one-way\``)
  }
  const c = lineProblem(body, 'Cleanup', CLEANUP_OK, '`none`, `done` or `#issue` for cleanup left for later')
  if (c) problems.push(c)
  const f = lineProblem(body, 'Friction', FRICTION_OK, '`none` or the friction issues filed, e.g. `#123, #124`')
  if (f) problems.push(f)
  const oneWay = d === 'one-way' || hits.length > 0
  const waiting = oneWay ? approvalProblem(events, owner, lastCommitAt) : null
  return { door: d, oneWay, hits, problems, waiting }
}

function selfTest() {
  const pats = [/^supabase\/migrations\//, /^\.github\/workflows\//]
  const ok = 'Door: two-way\nCleanup: none\nFriction: none\n'
  const ev = (event, login, at) => ({ event, label: { name: 'pm-approved' }, actor: { login }, created_at: at })
  const T = '2026-01-02T00:00:00Z'
  const cases = [
    ['good two-way', judge({ body: ok, files: ['src/a.ts'], patterns: pats }).problems.length, 0],
    ['good two-way is not one-way', judge({ body: ok, files: ['src/a.ts'], patterns: pats }).oneWay, false],
    ['bold markdown door', door('**Door:** one-way'), 'one-way'],
    ['template comment is not a door', door('<!-- Door: two-way -->'), null],
    ['unpicked template choice', door('Door: two-way | one-way'), 'both'],
    ['missing door', judge({ body: 'Cleanup: none\nFriction: none', files: [], patterns: pats }).problems.length, 1],
    ['missing cleanup and friction', judge({ body: 'Door: two-way', files: [], patterns: pats }).problems.length, 2],
    ['bad cleanup value', judge({ body: 'Door: two-way\nCleanup: later\nFriction: none', files: [], patterns: pats }).problems.length, 1],
    ['cleanup deferred to an issue', judge({ body: 'Door: two-way\nCleanup: deferred #12\nFriction: none', files: [], patterns: pats }).problems.length, 0],
    ['template choices left unpicked', judge({ body: 'Door: two-way\nCleanup: none | done | #issue\nFriction: none | #issue', files: [], patterns: [] }).problems.length, 2],
    ['friction issues listed', judge({ body: 'Door: two-way\nCleanup: done\nFriction: #3, #4', files: [], patterns: pats }).problems.length, 0],
    ['bad friction value', judge({ body: 'Door: two-way\nCleanup: done\nFriction: some', files: [], patterns: pats }).problems.length, 1],
    ['two-way touching a migration', judge({ body: ok, files: ['supabase/migrations/1.sql'], patterns: pats }).problems.length, 1],
    ['one-way unapproved waits', judge({ body: ok.replace('two-way', 'one-way'), files: [], patterns: pats, owner: 'o', lastCommitAt: '2026-01-01T00:00:00Z' }).waiting !== null, true],
    ['one-way approved by owner after last commit', judge({ body: ok.replace('two-way', 'one-way'), files: ['supabase/migrations/1.sql'], patterns: pats, events: [ev('labeled', 'o', T)], owner: 'o', lastCommitAt: '2026-01-01T00:00:00Z' }).waiting, null],
    ['approved by someone else', approvalProblem([ev('labeled', 'bot', T)], 'o', '2026-01-01T00:00:00Z') !== null, true],
    ['approved before the last commit', approvalProblem([ev('labeled', 'o', '2026-01-01T00:00:00Z')], 'o', T) !== null, true],
    ['approval removed', approvalProblem([ev('labeled', 'o', T), ev('unlabeled', 'o', '2026-01-03T00:00:00Z')], 'o', '2026-01-01T00:00:00Z') !== null, true],
    ['patterns file: comments ignored', parsePatterns('# header\n^supabase/migrations/   # schema\n\n^src/app/terms/').length, 2],
    ['patterns file: pattern matches', oneWayHits(['src/app/terms/page.tsx', 'src/x.ts'], parsePatterns('^src/app/terms/')).length, 1],
  ]
  let fail = 0
  for (const [name, got, want] of cases) if (got !== want) { console.log(`check-door: wrong on "${name}": got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); fail++ }
  if (fail) process.exit(1)
  console.log(`check-door: self-test ok (${cases.length} cases)`)
}

module.exports = { door, judge, parsePatterns, readPatterns, oneWayHits, approvalProblem }

if (require.main === module) {
  if (process.argv[2] === '--self-test') selfTest()
  else { console.log('usage: check-door.cjs --self-test'); process.exit(2) }
}
