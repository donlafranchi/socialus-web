// #1558 step 4 — backs up the whole old knowledge store before the switch:
// every table of the `knowledge` schema, one JSON-lines file each, plus a
// manifest of row counts and checksums, and a read-back that checks both.
//
// THIS REPOSITORY IS PUBLIC. The output goes to the private socialus-legal
// repo (e.g. ~/Projects/socialus-legal/knowledge-backup/<date>) and nowhere
// else; the script refuses a place inside this checkout. Agent key hashes are
// left out. Read-only against the database.
//
// Run: tsx scripts/knowledge/backup.ts --out <dir>      (DATABASE_URL, admin)
//      tsx scripts/knowledge/backup.ts --verify <dir>   (also reads the live counts when DATABASE_URL is set)

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { Client, type ClientBase } from 'pg'

const REPO = resolve(__dirname, '..', '..')
const SECRET_COLUMNS: Record<string, string[]> = { agents: ['key_hash'] }

export interface Manifest {
  taken_at: string
  tables: Record<string, { rows: number; sha256: string }>
}

export function assertPrivatePlace(dir: string): void {
  // Follow symlinks through the nearest existing ancestor, and compare without case (macOS).
  let head = resolve(dir)
  const tail: string[] = []
  while (!existsSync(head) && head !== resolve(head, '..')) {
    tail.unshift(head.slice(resolve(head, '..').length + 1))
    head = resolve(head, '..')
  }
  const p = resolve(realpathSync(head), ...tail)
  const lower = p.toLowerCase()
  const repo = realpathSync(REPO).toLowerCase()
  if (lower === repo || lower.startsWith(repo + sep)) {
    throw new Error(`${p} is inside this public repository. Back up to the private socialus-legal repo instead.`)
  }
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

async function tableNames(db: ClientBase): Promise<string[]> {
  const { rows } = await db.query<{ table_name: string }>(
    `select table_name from information_schema.tables where table_schema = 'knowledge' and table_type = 'BASE TABLE' order by 1`,
  )
  return rows.map((r) => r.table_name)
}

async function tableLines(db: ClientBase, table: string): Promise<string[]> {
  const secret = SECRET_COLUMNS[table] ?? []
  const strip = secret.map((c) => ` - '${c}'`).join('')
  const { rows } = await db.query<{ j: string }>(`select (to_jsonb(t)${strip})::text as j from knowledge."${table}" t order by 1`)
  return rows.map((r) => r.j)
}

export async function exportStore(db: ClientBase, dir: string): Promise<Manifest> {
  assertPrivatePlace(dir)
  mkdirSync(dir, { recursive: true })
  const manifest: Manifest = { taken_at: new Date().toISOString(), tables: {} }
  for (const t of await tableNames(db)) {
    const body = (await tableLines(db, t)).map((l) => l + '\n').join('')
    writeFileSync(resolve(dir, `${t}.jsonl`), body)
    manifest.tables[t] = { rows: body === '' ? 0 : body.split('\n').length - 1, sha256: sha(body) }
  }
  writeFileSync(resolve(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}

/** Reads the files back: every table present, every count and checksum as written, and, with a database, the same counts as live. */
export async function verifyExport(dir: string, db?: ClientBase): Promise<{ problems: string[]; tables: number }> {
  const problems: string[] = []
  const manifest = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8')) as Manifest
  for (const [t, m] of Object.entries(manifest.tables)) {
    const file = resolve(dir, `${t}.jsonl`)
    if (!existsSync(file)) {
      problems.push(`${t}: file missing`)
      continue
    }
    const body = readFileSync(file, 'utf8')
    const lines = body === '' ? [] : body.split('\n').slice(0, -1)
    if (lines.length !== m.rows) problems.push(`${t}: ${lines.length} rows read, ${m.rows} written`)
    else if (sha(body) !== m.sha256) problems.push(`${t}: contents differ from the checksum`)
    for (const l of lines) {
      try {
        JSON.parse(l)
      } catch {
        problems.push(`${t}: a row is not JSON`)
        break
      }
    }
  }
  if (db) {
    for (const t of await tableNames(db)) {
      if (!manifest.tables[t]) problems.push(`${t}: in the store but not in the backup`)
      else {
        const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from knowledge."${t}"`)
        if (rows[0].n !== manifest.tables[t].rows) problems.push(`${t}: ${rows[0].n} rows live now, ${manifest.tables[t].rows} in the backup`)
      }
    }
  }
  return { problems, tables: Object.keys(manifest.tables).length }
}

async function main(): Promise<void> {
  const arg = (n: string) => {
    const i = process.argv.indexOf(`--${n}`)
    return i === -1 ? undefined : process.argv[i + 1]
  }
  const url = process.env.DATABASE_URL
  const db = url ? new Client({ connectionString: url }) : undefined
  await db?.connect()
  try {
    const out = arg('out')
    const verify = arg('verify')
    if (out) {
      if (!db) throw new Error('DATABASE_URL is not set.')
      await db.query('begin read only')
      const m = await exportStore(db, out)
      console.log(`Exported ${Object.keys(m.tables).length} tables to ${resolve(out)}: ${Object.entries(m.tables).map(([t, v]) => `${t} ${v.rows}`).join(', ')}`)
    }
    const dir = verify ?? out
    if (!dir) throw new Error('Give --out <dir> or --verify <dir>.')
    const r = await verifyExport(dir, db)
    if (r.problems.length) throw new Error(`The backup does not read back whole:\n- ${r.problems.join('\n- ')}`)
    console.log(`Read back whole: ${r.tables} tables${db ? ', counts match the live store' : ''}.`)
  } finally {
    await db?.end()
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
