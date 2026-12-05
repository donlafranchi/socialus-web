// #1583 — entering and leaving the store's login, for the loader, the key tool and their tests.
import type { ClientBase } from 'pg'

export const PERSON = 'the PM'

/** Inside an open transaction, on the admin connection: mint this run's key and act as the store's login. */
export async function enterStore(db: ClientBase, agent: string, person = PERSON): Promise<void> {
  const { rows } = await db.query<{ key: string }>(
    `select knowledge.add_agent($1, $2, '{}', true) as key`,
    [agent, person],
  )
  await db.query('grant knowledge_store to current_user')
  await db.query('set local role knowledge_store')
  await db.query(`select set_config('knowledge.key', $1, true)`, [rows[0].key])
}

/** Back to the admin connection; the role grant and this run's key are both withdrawn before commit. */
export async function leaveStore(db: ClientBase, agent: string): Promise<void> {
  await db.query(`select set_config('knowledge.key', '', true)`)
  await db.query('reset role')
  await db.query('revoke knowledge_store from current_user')
  await db.query('select knowledge.revoke_agent($1)', [agent])
}
