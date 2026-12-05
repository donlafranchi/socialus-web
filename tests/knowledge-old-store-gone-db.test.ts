import { runSqlSuite } from './support/sql-suite'

// #1583: the old knowledge store is deleted and the new one still works. The tests are SQL, in supabase/tests/knowledge_old_store_gone.sql.
runSqlSuite({
  file: 'knowledge_old_store_gone.sql',
  title: '#1583: the old knowledge store is gone',
  claim: 'no table, view or function of the old knowledge store is left, and keys, domains, put, guides, concepts and tree still work',
  atLeast: 6,
})
