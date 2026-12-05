-- #1583: the old knowledge store is gone and the new one still works.
-- Run by tests/knowledge-old-store-gone-db.test.ts like the other knowledge
-- suites: each "-- test:" block in its own transaction after the preamble,
-- rolled back.

-- preamble
select set_config('knowledge.department_limits', 'on', true);
select set_config('t.ops',   knowledge.add_agent('t-ops',   'the PM',    '{}',         true),  true);
select set_config('t.build', knowledge.add_agent('t-build', 'a builder', '{building}', false), true);
create function pg_temp.refused(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;
create function pg_temp.act(p_agent text) returns text language sql as $$
  select set_config('knowledge.key', coalesce(current_setting('t.' || p_agent, true), ''), true)
$$;

-- test: every table and view of the old store is gone, and only the new store's and the keys' remain
do $$
declare
  have text[];
begin
  select array_agg(c.relname order by c.relname) into have
    from pg_class c where c.relnamespace = 'knowledge'::regnamespace and c.relkind in ('r', 'v', 'm', 'S');
  assert have = array['agents', 'asks', 'concepts', 'departments', 'domains', 'edge_kinds', 'edges', 'frameworks', 'guides', 'levels', 'node_parents', 'nodes', 'settings', 'slugs', 'v2_history'],
    'the knowledge schema holds: ' || array_to_string(have, ', ');
  assert not exists (select 1 from pg_class c where c.relnamespace = 'knowledge'::regnamespace and c.relname in ('records', 'history', 'concerns', 'links', 'conditions', 'shipped', 'placements', 'unanswered')),
    'an old table is still there';
end $$;

-- test: every function of the old store is gone, and only the new store's and the keys' remain
do $$
declare
  have text[];
begin
  select array_agg(distinct p.proname order by p.proname) into have from pg_proc p where p.pronamespace = 'knowledge'::regnamespace;
  assert have = array['_agent', '_check_departments', '_v2_append_only', '_v2_arr', '_v2_known', '_v2_log', '_v2_no_delete', '_v2_slug', '_v2_writer', '_writer',
    'add_agent', 'concept', 'department_limits_on', 'find_concepts', 'find_guides', 'guide', 'has_key', 'is_operator', 'legal_access', 'put_ask', 'put_concept',
    'put_edge', 'put_guide', 'put_node', 'revoke_agent', 'set_department_limits', 'tree', 'whoami'],
    'the knowledge schema has functions: ' || array_to_string(have, ', ');
  assert pg_temp.refused('select knowledge.record(''{}'', ''x'')') is not null, 'knowledge.record still runs';
  assert pg_temp.refused('select knowledge.live_state()') is not null, 'knowledge.live_state still runs';
end $$;

-- test: no policy, trigger or function in the schema is left reading an old table
do $$
begin
  assert not exists (select 1 from pg_policies where schemaname = 'knowledge' and policyname !~ '^(v2_|agents_|departments_)'),
    'a policy of the old store is left';
  assert (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'knowledge'::regnamespace and not t.tgisinternal
            and c.relname not in ('guides', 'concepts', 'nodes', 'asks', 'slugs', 'v2_history', 'edges')) = 0,
    'a trigger of the old store is left';
end $$;

-- test: keys still work: an agent is known by its key, a revoked key is not
do $$
begin
  perform pg_temp.act('build');
  assert knowledge.whoami() ->> 'agent' = 't-build', 'a department key is not known';
  assert knowledge.has_key(), 'has_key is false for a live key';
  perform knowledge.revoke_agent('t-build');
  assert knowledge.whoami() is null, 'a revoked key is still known';
  assert not knowledge.has_key(), 'has_key is true for a revoked key';
end $$;

-- test: the new store writes and reads as the store's own login, with domains and legal access
do $$
begin
  execute format('grant usage on schema %s to knowledge_store', pg_my_temp_schema()::regnamespace);
  grant knowledge_store to current_user;
  set local role knowledge_store;
  perform pg_temp.act('ops');
  assert knowledge.put_guide('{"slug":"principle.after-the-drop","kind":"principle","text":"The new store runs alone.","domain":"building","status":"live","holds":"always"}', 'test') ->> 'result' = 'created',
    'a guide was not created';
  assert (select count(*) from knowledge.find_guides('runs alone')) = 1, 'a guide is not found by its words';
  assert knowledge.guide('principle.after-the-drop') is not null, 'a guide is not read by slug';
  assert knowledge.put_concept('{"slug":"concept.after-the-drop","name":"After the drop","text":"A noun.","domain":"building","status":"live","holds":"always"}', 'test') ->> 'result' = 'created',
    'a concept was not created';
  assert knowledge.concept('concept.after-the-drop') is not null, 'a concept is not read by slug';
  assert knowledge.put_node('{"slug":"outcome.after-the-drop","level":"outcome","name":"O","why":"w","domain":"building","status":"approved","placements":[{"framework":"opportunity-tree"}]}', 'test') ->> 'result' = 'created',
    'a node was not created';
  assert knowledge.tree('outcome.after-the-drop') is not null, 'tree does not read a node';
  assert pg_temp.refused('select count(*) from knowledge.records') ~* 'does not exist', 'the store login still sees records';
end $$;

-- test: a department key still edits only its own domain, and legal needs legal access
do $$
declare
  msg text;
begin
  execute format('grant usage on schema %s to knowledge_store', pg_my_temp_schema()::regnamespace);
  grant knowledge_store to current_user;
  set local role knowledge_store;
  perform pg_temp.act('build');
  msg := pg_temp.refused($q$select knowledge.put_guide('{"slug":"rule.fin","kind":"rule","text":"t","domain":"finance","status":"live","holds":"always"}', 'x')$q$);
  assert msg is not null, 'a building key wrote a finance guide';
  msg := pg_temp.refused($q$select knowledge.put_guide('{"slug":"rule.law","kind":"rule","text":"t","domain":"legal","status":"live","holds":"always"}', 'x')$q$);
  assert msg ~* 'legal', 'a building key wrote a legal guide: ' || coalesce(msg, 'no refusal');
end $$;
