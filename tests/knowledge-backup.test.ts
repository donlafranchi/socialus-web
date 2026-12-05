import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from 'pg'
import { exportStore, verifyExport, assertPrivatePlace } from '../scripts/knowledge/backup'
import { enterStore, leaveStore } from '../scripts/knowledge/store'
import { requireRunnable } from './support/runnable'
import { databaseWriteSafety } from './support/write-safe'

describe('where a backup may go', () => {
  it('refuses a place inside this public repository', () => {
    expect(() => assertPrivatePlace(join(__dirname, '..', 'backups'))).toThrow(/public/)
    expect(() => assertPrivatePlace(join(__dirname, '..', 'scripts'))).toThrow(/public/)
  })
  it('accepts a place outside it', () => {
    expect(() => assertPrivatePlace(join(tmpdir(), 'x'))).not.toThrow()
  })
})

const DATABASE_URL = process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL
const safety = databaseWriteSafety(DATABASE_URL, process.env)
const RUNNABLE = requireRunnable({
  claim: 'the whole old store exports and reads back whole',
  available: safety.safe,
  remedy: `${safety.reason} Recipe in .env.local.example`,
})

describe.skipIf(!RUNNABLE)('the store export', () => {
  let db: Client
  beforeAll(async () => {
    db = new Client({ connectionString: DATABASE_URL })
    await db.connect()
  })
  afterAll(async () => {
    await db?.end()
  })

  it('writes every table with a manifest, reads back whole, and fails when a file is touched', async () => {
    await db.query('begin')
    try {
      await enterStore(db, 'backup-test', 'the PM')
      await db.query(
        `select knowledge.put_guide('{"slug":"principle.backup-probe","kind":"principle","text":"Backup probe","domain":"building","status":"live","holds":"always"}', 'backup test')`,
      )
      await leaveStore(db, 'backup-test')
      const dir = mkdtempSync(join(tmpdir(), 'kbackup-'))
      const manifest = await exportStore(db, dir)
      expect(manifest.tables.guides.rows).toBeGreaterThanOrEqual(1)
      expect(manifest.tables.agents).toBeDefined()
      expect(readFileSync(join(dir, 'agents.jsonl'), 'utf8')).not.toContain('key_hash')
      const ok = await verifyExport(dir, db)
      expect(ok.problems).toEqual([])
      const live = (await db.query('select count(*)::int as n from knowledge.guides')).rows[0].n
      expect(manifest.tables.guides.rows).toBe(live)

      writeFileSync(join(dir, 'guides.jsonl'), readFileSync(join(dir, 'guides.jsonl'), 'utf8').replace('Backup probe', 'Changed'))
      expect((await verifyExport(dir, db)).problems.join(' ')).toMatch(/guides/)
    } finally {
      await db.query('rollback')
    }
  }, 60_000)
})
