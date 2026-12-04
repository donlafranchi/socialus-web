#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS, so actions/github-script can require() it */
// The friction sweep (factory practices, the PM's ask of 2026-12-04). Agents file what made their work hard as
// `friction` issues; once a week this groups the open ones that share a cause into one chore an agent can pick up,
// so ten papercuts about the same slow check become one fix instead of ten tickets.
//   group    two or more open, ungrouped friction issues that share an `area:` label or two meaningful words in the
//            title or "Where" section.
//   output   one `chore · friction: …` issue per group, listing its reports; each report gets `friction-grouped` so
//            it is not grouped twice. Nothing is closed: the PR that fixes the chore closes the reports.
// Deterministic on purpose: the grouping is a script; deciding the fix is the agent's job.
// Vendored: socialus-ops is the home; socialus-web and socialus-plan carry identical copies.
// Usage: node scripts/friction-digest.cjs --self-test
const STOP = new Set(('a an and are as at be but by can do does for from has have how i in into is it its no not of on or ' +
  'our so that the then there this to too was we were what when where which while who why will with without you your ' +
  'friction chore agent agents again every each one two run runs ran step steps file files make makes made get gets got ' +
  'need needs needed missing slow fails failing failed repeat repeated time takes took long work working pr prs issue issues').split(' '))

function words(text) {
  return [...new Set((text || '').toLowerCase().replace(/<!--[\s\S]*?-->/g, ' ').replace(/[`*_#>()[\]{}:;,.!?"']/g, ' ')
    .split(/\s+/).map((w) => w.replace(/^[-/]+|[-/]+$/g, '')).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)))]
}

function whereSection(body) {
  const m = (body || '').match(/\*\*Where:\*\*([\s\S]*?)(\n\*\*|$)/)
  return m ? m[1] : ''
}

// issues: [{ number, title, body, labels: [name] }]. Returns [{ key, words, members: [number] }], largest first.
function group(issues) {
  const items = issues.map((i) => ({
    n: i.number,
    area: (i.labels || []).find((l) => l.startsWith('area:')) || null,
    w: new Set(words(`${i.title} ${whereSection(i.body)}`)),
  }))
  const parent = new Map(items.map((i) => [i.n, i.n]))
  const find = (x) => (parent.get(x) === x ? x : find(parent.get(x)))
  const join = (a, b) => parent.set(find(a), find(b))
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j]
      const shared = [...a.w].filter((w) => b.w.has(w)).length
      if (shared >= 2 || (a.area && a.area === b.area && shared >= 1)) join(a.n, b.n)
    }
  }
  const groups = new Map()
  for (const it of items) {
    const r = find(it.n)
    if (!groups.has(r)) groups.set(r, [])
    groups.get(r).push(it)
  }
  return [...groups.values()].filter((g) => g.length >= 2).map((g) => {
    const count = new Map()
    for (const it of g) for (const w of it.w) count.set(w, (count.get(w) || 0) + 1)
    const top = [...count.entries()].filter(([, c]) => c >= 2).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 3).map(([w]) => w)
    const area = g.find((it) => it.area)?.area || null
    const members = g.map((it) => it.n).sort((x, y) => x - y)
    return { key: `friction-group:${members.join('-')}`, words: top.length ? top : [area || 'mixed'], area, members }
  }).sort((x, y) => y.members.length - x.members.length)
}

function choreIssue(g, repoHasKind) {
  const title = `chore · friction: ${g.words.join(', ')} (${g.members.length} reports)`
  const lines = [
    `<!-- ${g.key} -->`,
    ...(repoHasKind ? ['**Kind:** chore', '**Scenario:** none', '**Path:** well-worn', ''] : []),
    `Agents reported the same kind of friction ${g.members.length} times. Find the shared cause and fix it once.`,
    '',
    ...g.members.map((n) => `- #${n}`),
    '',
    'The PR that fixes this lists the reports it settles as `Closes #…`, one per line. A report that turns out to be',
    'a different problem: remove its `friction-grouped` label so next week\'s sweep looks at it again.',
  ]
  return { title, body: lines.join('\n'), labels: ['chore', 'friction-group', ...(g.area ? [g.area] : [])] }
}

function selfTest() {
  const I = (number, title, labels = [], where = '') => ({ number, title, body: where ? `**Where:** ${where}\n` : '', labels })
  const issues = [
    I(1, 'friction: browser suite times out on cold Supabase start', [], 'ci.yml supabase start'),
    I(2, 'friction: Supabase start in CI hangs, browser suite retried 3 times'),
    I(3, 'friction: docs disagree about migration order'),
    I(4, 'friction: map pins render twice', ['area:explore-map']),
    I(5, 'friction: map tiles slow on cold load', ['area:explore-map']),
    I(6, 'friction: one-off typo in a comment'),
  ]
  const g = group(issues)
  const checks = [
    ['two groups found', g.length, 2],
    ['supabase/browser reports grouped', JSON.stringify(g.find((x) => x.members.includes(1))?.members), '[1,2]'],
    ['area reports grouped', JSON.stringify(g.find((x) => x.members.includes(4))?.members), '[4,5]'],
    ['a lone report stays alone', g.some((x) => x.members.includes(3) || x.members.includes(6)), false],
    ['stop words never name a group', g.every((x) => x.words.every((w) => !STOP.has(w))), true],
    ['chore title names the count', choreIssue(g[0], true).title.endsWith('(2 reports)'), true],
    ['chore body carries issue-lint fields where the repo needs them', /\*\*Kind:\*\* chore/.test(choreIssue(g[0], true).body), true],
    ['chore body lists every report', choreIssue(g[0], false).body.includes('- #1') && choreIssue(g[0], false).body.includes('- #2'), true],
    ['nothing groups with too little in common', group([I(7, 'friction: slow lint'), I(8, 'friction: slow seeds')]).length, 0],
  ]
  let fail = 0
  for (const [name, got, want] of checks) if (got !== want) { console.log(`friction-digest: wrong on "${name}": got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); fail++ }
  if (fail) process.exit(1)
  console.log(`friction-digest: self-test ok (${checks.length} cases)`)
}

module.exports = { words, group, choreIssue }

if (require.main === module) {
  if (process.argv[2] === '--self-test') selfTest()
  else { console.log('usage: friction-digest.cjs --self-test'); process.exit(2) }
}
