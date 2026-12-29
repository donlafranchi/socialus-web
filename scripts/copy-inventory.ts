// The app's words, in one list, for the copywriter: every member-facing string
// with the screen it shows on, the exact words, any voice-rule flags, and when
// it last changed. Also the voice check (copy-voice.test.ts) reads the same list.
//
// Run: npx tsx scripts/copy-inventory.ts              (rewrite docs/copy-inventory.csv)
//      npx tsx scripts/copy-inventory.ts --baseline (record today's error flags as known,
//                                            so the check fails only on new ones)
//
// It reads the code, so it is always as true as the code is. It does not change
// any copy: edits go through a normal PR (docs/COPYWRITER.md).
//
// What counts as member-facing: text between JSX tags, prose-looking attribute
// values (placeholder, aria-label, title...), and string literals that read as
// prose (a letter and a space), in src/app, src/components and src/lib. Operator
// and dev screens, API routes, tests, comments, class names, queries and log
// lines are left out. It is a heuristic: it will catch a few non-copy strings
// and miss words built at runtime. Good enough to hand a copywriter a full list.

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import { checkCopy, type Flag } from './copy-voice'

export const ROOTS = ['src/app', 'src/components', 'src/lib']
export const OUT = 'docs/copy-inventory.csv'
export const BASELINE = 'scripts/copy-voice-baseline.json'

// Folders that are not member-facing.
const SKIP_DIR = /^(\(dev\)|admin|api|ontology|staff|__\w+__|node_modules)$/
// Attributes whose values are never words.
const NON_COPY_ATTR =
  /^(className|class|id|key|href|src|type|name|role|variant|size|method|action|target|rel|autoComplete|inputMode|pattern|as|style|htmlFor|d|viewBox|fill|stroke|strokeWidth|xmlns|sizes|srcSet|accept|lang|dir|tone|kind|icon|color|align|justify|testId|data-[\w-]+|aria-(controls|describedby|labelledby|live|haspopup|current|expanded|hidden))$/
// Calls whose string arguments are queries, classes, logs or routes.
const NON_COPY_CALL =
  /^(select|eq|neq|in|is|order|rpc|from|match|filter|or|like|ilike|contains|textSearch|upsert|insert|update|delete|limit|range|single|maybeSingle|fetch|cn|clsx|twMerge|cva|redirect|permanentRedirect|revalidatePath|revalidateTag|notFound|require|import|get|set|has|getAll|searchParams|startsWith|endsWith|includes|split|replace|replaceAll|test|exec|matchAll|querySelector|querySelectorAll|addEventListener|removeEventListener|createElement|setAttribute|getAttribute|postMessage|captureException|captureMessage|log|warn|error|info|debug|trace|track|flag|isEnabled|env|Error|TypeError|RangeError|RegExp|Date|URL|URLSearchParams|toLocaleString|toLocaleDateString|toLocaleTimeString|DateTimeFormat|NumberFormat|padStart|padEnd)$/
// A handler's own error code ("metro.waitlist_join: ...") is not member-facing.
const INTERNAL = /^[\w.[\]-]+:\s/

export interface Entry {
  screen: string
  text: string
  file: string
  line: number
  flags: Flag[]
}

export function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return SKIP_DIR.test(e.name) ? [] : files(p)
    return /\.(tsx?)$/.test(e.name) && !/\.(test|spec|stories)\.|\.d\.ts$/.test(e.name) ? [p] : []
  })
}

/** Where a file's words show up, in words a copywriter can follow. */
export function screenFor(file: string): string {
  const f = file.split(sep).join('/')
  if (f.startsWith('src/app/')) {
    const parts = f.slice('src/app/'.length).split('/')
    const name = parts.pop()!
    const route = '/' + parts.filter((p) => !/^\(.*\)$/.test(p) && !p.startsWith('_')).join('/')
    const base = name.replace(/\.tsx?$/, '')
    return ['page', 'layout', 'loading', 'error', 'not-found', 'template'].includes(base)
      ? `Page ${route}${base === 'page' ? '' : ` (${base})`}`
      : `Page ${route} (${base})`
  }
  if (f.startsWith('src/components/')) {
    const parts = f.slice('src/components/'.length).replace(/\.tsx?$/, '').split('/')
    return `Shared piece: ${parts.join(' / ')}`
  }
  return `Shared words: ${f.replace(/^src\/lib\//, '').replace(/\.tsx?$/, '')}`
}

const ENTITIES: Record<string, string> = { rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', apos: "'", quot: '"', amp: '&', nbsp: ' ', mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', middot: '\u00b7', lt: '<', gt: '>' }
const clean = (s: string) =>
  s.replace(/&(\w+);/g, (m, n: string) => ENTITIES[n] ?? m).replace(/\s+/g, ' ').trim()
const hasLetter = (s: string) => /[A-Za-z]/.test(s)
/** Reads like words rather than a token: a space between letters, and no CSS-class shape. */
export function looksLikeProse(s: string): boolean {
  if (!hasLetter(s) || !/[A-Za-z]\S*\s+\S*[A-Za-z]/.test(s)) return false
  if (INTERNAL.test(s)) return false
  if (/^(https?:|\/|#|\.|@|\$|\{|<|\[)/.test(s)) return false
  // sql and css selectors
  if (/^\s*(select|insert|update|delete|with|create|alter|drop)\s/.test(s)) return false
  if (/\[data-[\w-]+|::?[a-z-]+\(|\{\s*[a-z-]+\s*:/.test(s)) return false
  const tokens = s.split(/\s+/)
  // tailwind / css classes: lowercase tokens with -, :, / or [ ] in them
  if (tokens.filter((t) => /^[!a-z0-9]*[-:/[\]][a-z0-9\-:/[\].%#()_,]*$/.test(t)).length >= tokens.length / 2) return false
  // snake_case or dotted identifiers, sql column lists
  if (tokens.every((t) => /^[a-z0-9_.*,()!:]+$/.test(t)) && /[_.*(]/.test(s)) return false
  return true
}

function templateText(node: ts.TemplateExpression, sf: ts.SourceFile): string {
  let out = node.head.text
  for (const span of node.templateSpans) out += `{${span.expression.getText(sf)}}` + span.literal.text
  return out
}

function calleeName(call: ts.CallExpression | ts.NewExpression): string {
  const e = call.expression
  if (ts.isIdentifier(e)) return e.text
  if (ts.isPropertyAccessExpression(e)) {
    // console.log, logger.warn, Sentry.captureException
    if (ts.isIdentifier(e.expression) && /^(console|logger|log|Sentry|posthog|analytics)$/.test(e.expression.text)) return 'log'
    return e.name.text
  }
  return ''
}

/** Skip strings whose job is code, not words: imports, keys, comparisons, types, query calls. */
function inCodePosition(node: ts.Node): boolean {
  let child: ts.Node = node
  for (let p = node.parent; p; child = p, p = p.parent) {
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isImportTypeNode(p)) return true
    if (ts.isLiteralTypeNode(p) || ts.isTypeNode(p)) return true
    if (ts.isPropertyAssignment(p) && p.name === child) return true
    if (ts.isElementAccessExpression(p) && p.argumentExpression === child) return true
    if (ts.isBinaryExpression(p) && /^(===|!==|==|!=|in|instanceof)$/.test(p.operatorToken.getText())) return true
    if (ts.isCaseClause(p) && p.expression === child) return true
    if (ts.isJsxAttribute(p)) return NON_COPY_ATTR.test(p.name.getText())
    if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && p.expression !== child) {
      if (NON_COPY_CALL.test(calleeName(p))) return true
    }
    if (ts.isThrowStatement(p)) return true
    if (ts.isExpressionStatement(p) && ts.isStringLiteral(p.expression)) return true // 'use client'
    // stop climbing at a statement or JSX boundary
    if (ts.isBlock(p) || ts.isSourceFile(p) || ts.isJsxElement(p) || ts.isJsxExpression(p)) return false
  }
  return false
}

export function extract(source: string, file: string): Entry[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out: Entry[] = []
  const screen = screenFor(file)
  const push = (node: ts.Node, raw: string) => {
    const text = clean(raw)
    if (!text) return
    out.push({ screen, text, file: file.split(sep).join('/'), line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, flags: checkCopy(text) })
  }
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      const t = clean(node.text)
      if (/[A-Za-z]{2}/.test(t)) push(node, t)
    } else if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) {
      const t = node.initializer.text
      if (!NON_COPY_ATTR.test(node.name.getText()) && hasLetter(t) && (looksLikeProse(t) || /^[A-Z][a-z]+[.!?]?$/.test(t))) push(node, t)
      return
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (looksLikeProse(node.text) && !inCodePosition(node)) push(node, node.text)
    } else if (ts.isTemplateExpression(node)) {
      const t = templateText(node, sf)
      if (looksLikeProse(t.replace(/\{[^}]*\}/g, 'x')) && !inCodePosition(node)) push(node, t)
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return out
}

export function collect(root = process.cwd()): Entry[] {
  const all: Entry[] = []
  for (const r of ROOTS) for (const f of files(join(root, r))) all.push(...extract(readFileSync(f, 'utf8'), relative(root, f)))
  return all
}

/** Date each line was last changed, from git blame. */
function lastChanged(file: string): Map<number, string> {
  const m = new Map<number, string>()
  try {
    const out = execFileSync('git', ['blame', '--line-porcelain', '--', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    let line = 0
    for (const l of out.split('\n')) {
      const h = /^[0-9a-f]{40} \d+ (\d+)/.exec(l)
      if (h) line = Number(h[1])
      else if (l.startsWith('committer-time ')) m.set(line, new Date(Number(l.slice(15)) * 1000).toISOString().slice(0, 10))
    }
  } catch {
    /* untracked file: no date */
  }
  return m
}

/** Key for the known-flags baseline: stable across line moves. */
export const baselineKey = (e: Entry, rule: string) => `${e.file} | ${rule} | ${e.text}`

const csv = (s: string | number) => (/[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s))

function main() {
  const entries = collect().sort((a, b) => a.screen.localeCompare(b.screen) || a.file.localeCompare(b.file) || a.line - b.line)
  if (process.argv.includes('--baseline')) {
    const keys = [...new Set(entries.flatMap((e) => e.flags.filter((f) => f.level === 'error').map((f) => baselineKey(e, f.rule))))].sort()
    writeFileSync(BASELINE, JSON.stringify(keys, null, 2) + '\n')
    console.log(`${BASELINE}: ${keys.length} known flags recorded`)
    return
  }
  const dates = new Map<string, Map<number, string>>()
  const rows = [['Screen', 'Words', 'Voice flags', 'Last changed', 'Where in the code'].join(',')]
  for (const e of entries) {
    if (!dates.has(e.file)) dates.set(e.file, lastChanged(e.file))
    const flags = e.flags.map((f) => `${f.level === 'error' ? '' : 'check: '}${f.rule}`).join('; ')
    rows.push([e.screen, e.text, flags, dates.get(e.file)!.get(e.line) ?? '', `${e.file}:${e.line}`].map(csv).join(','))
  }
  writeFileSync(OUT, rows.join('\n') + '\n')
  const flagged = entries.filter((e) => e.flags.length).length
  console.log(`${OUT}: ${entries.length} strings, ${flagged} with voice flags, ${new Set(entries.map((e) => e.screen)).size} screens`)
}

if (process.argv[1]?.endsWith('copy-inventory.ts')) main()
