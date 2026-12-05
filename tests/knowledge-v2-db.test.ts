import { runSqlSuite } from './support/sql-suite'

// #1558: knowledge store v2. The tests are SQL, in supabase/tests/knowledge_v2.sql.
runSqlSuite({
  file: 'knowledge_v2.sql',
  title: '#1558: knowledge store v2',
  claim: 'a node needs a parent exactly one level up, every record needs a domain, and tree() returns both trees with their gaps',
  atLeast: 9,
})
