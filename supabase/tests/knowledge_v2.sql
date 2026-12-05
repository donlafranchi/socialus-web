-- #1558: knowledge store v2: guides, concepts, planning trees, each with a domain.
-- Run by tests/knowledge-v2-db.test.ts like the other knowledge suites: each
-- "-- test:" block in its own transaction after the preamble, rolled back.

-- preamble
select set_config('knowledge.department_limits', 'on', true);  -- this suite tests the limits
select set_config('t.ops',   knowledge.add_agent('t-ops',   'the PM',       '{}',         true),  true);
select set_config('t.build', knowledge.add_agent('t-build', 'a builder',    '{building}', false), true);
select set_config('t.fin',   knowledge.add_agent('t-fin',   'a bookkeeper', '{finance}',  false), true);
select set_config('t.law',   knowledge.add_agent('t-law',   'counsel',      '{legal}',    false), true);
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
do $$ begin execute format('grant usage on schema %s to knowledge_store', pg_my_temp_schema()::regnamespace); end $$;
grant knowledge_store to current_user;
set local role knowledge_store;
select pg_temp.act('ops');

-- the three frameworks come as data, each with its levels in order
select knowledge.put_node('{"slug":"outcome.o","level":"outcome","name":"O","why":"w","domain":"building","status":"approved","placements":[{"framework":"opportunity-tree"}]}', 'seed');
select knowledge.put_node('{"slug":"opportunity.p","level":"opportunity","name":"P","why":"w","domain":"building","status":"approved","placements":[{"framework":"opportunity-tree","parent":"outcome.o"}]}', 'seed');
select knowledge.put_node('{"slug":"solution.s","level":"solution","name":"S","why":"w","domain":"building","status":"idea","was":["F900"],"placements":[{"framework":"opportunity-tree","parent":"opportunity.p"}]}', 'seed');
select knowledge.put_node('{"slug":"strategic-theme.t","level":"strategic-theme","name":"T","why":"w","domain":"building","status":"ruled","placements":[{"framework":"delivery"}]}', 'seed');
select knowledge.put_node('{"slug":"epic.e","level":"epic","name":"E","why":"w","domain":"building","status":"ruled","placements":[{"framework":"delivery","parent":"strategic-theme.t"}]}', 'seed');
select knowledge.put_node('{"slug":"feature.f","level":"feature","name":"F","why":"w","domain":"building","status":"built","was":["F076"],"placements":[{"framework":"delivery","parent":"epic.e"}]}', 'seed');
select knowledge.put_edge('feature.f', 'solution.s', 'serves', 'seed');

-- test: a node whose parent is two levels up is refused
do $$
begin
  assert pg_temp.refused($q$select knowledge.put_node('{"slug":"solution.skip","level":"solution","name":"X","why":"w","domain":"building","status":"idea","placements":[{"framework":"opportunity-tree","parent":"outcome.o"}]}', 'r')$q$) ~* 'one level up',
    'a solution under an outcome (two levels up) was accepted';
  assert (select count(*) from knowledge.nodes where slug = 'solution.skip') = 0, 'the refused node was stored';
end $$;

-- test: a node below the top needs a parent, and a top node takes none
do $$
begin
  assert pg_temp.refused($q$select knowledge.put_node('{"slug":"solution.orphan","level":"solution","name":"X","why":"w","domain":"building","status":"idea","placements":[{"framework":"opportunity-tree"}]}', 'r')$q$) ~* 'needs a parent',
    'a non-top node with no parent was accepted';
  assert pg_temp.refused($q$select knowledge.put_node('{"slug":"outcome.low","level":"outcome","name":"X","why":"w","domain":"building","status":"idea","placements":[{"framework":"opportunity-tree","parent":"outcome.o"}]}', 'r')$q$) is not null,
    'a top node with a parent was accepted';
end $$;

-- test: a parent in another framework is refused, and a slug starts with its level
do $$
begin
  assert pg_temp.refused($q$select knowledge.put_node('{"slug":"epic.cross","level":"epic","name":"X","why":"w","domain":"building","status":"idea","placements":[{"framework":"delivery","parent":"outcome.o"}]}', 'r')$q$) is not null,
    'a delivery epic under an opportunity-tree outcome was accepted';
  assert pg_temp.refused($q$select knowledge.put_node('{"slug":"feature.wrongprefix","level":"epic","name":"X","why":"w","domain":"building","status":"idea","placements":[{"framework":"delivery","parent":"strategic-theme.t"}]}', 'r')$q$) ~* 'slug',
    'a slug whose prefix is not its level was accepted';
  assert pg_temp.refused($q$select knowledge.put_node('{"slug":"epic.nolevel","level":"theme","name":"X","why":"w","domain":"building","status":"idea","placements":[{"framework":"delivery"}]}', 'r')$q$) is not null,
    'an unknown level was accepted';
end $$;

-- test: a record with no domain is refused, and so is an unknown domain
do $$
begin
  assert pg_temp.refused($q$select knowledge.put_node('{"slug":"outcome.nodomain","level":"outcome","name":"X","why":"w","status":"idea","placements":[{"framework":"opportunity-tree"}]}', 'r')$q$) ~* 'domain',
    'a node with no domain was accepted';
  assert pg_temp.refused($q$select knowledge.put_guide('{"slug":"principle.nodomain","kind":"principle","name":"X","text":"t","why":"w","status":"live","holds":"always"}', 'r')$q$) ~* 'domain',
    'a guide with no domain was accepted';
  assert pg_temp.refused($q$select knowledge.put_concept('{"slug":"concept.nodomain","name":"X","text":"t","why":"w","status":"live"}', 'r')$q$) ~* 'domain',
    'a concept with no domain was accepted';
  assert pg_temp.refused($q$select knowledge.put_guide('{"slug":"principle.baddomain","kind":"principle","name":"X","text":"t","why":"w","status":"live","domain":"cooking"}', 'r')$q$) ~* 'domain',
    'a guide in an unknown domain was accepted';
  assert (select count(*) from knowledge.domains) >= 8, 'design and marketing are not domain values';
end $$;

-- test: a story sits in two frameworks, one parent in each
do $$
begin
  perform knowledge.put_node('{"slug":"story-map.m","level":"story-map","name":"M","why":"w","domain":"building","status":"live","placements":[{"framework":"story-map"}]}', 'r');
  perform knowledge.put_node('{"slug":"activity.a","level":"activity","name":"A","why":"w","domain":"building","status":"live","placements":[{"framework":"story-map","parent":"story-map.m"}]}', 'r');
  perform knowledge.put_node('{"slug":"step.st","level":"step","name":"St","why":"w","domain":"building","status":"live","placements":[{"framework":"story-map","parent":"activity.a"}]}', 'r');
  perform knowledge.put_node('{"slug":"release-slice.rs","level":"release-slice","name":"R","why":"w","domain":"building","status":"planned","placements":[{"framework":"story-map","parent":"story-map.m"}]}', 'r');
  perform knowledge.put_node('{"slug":"story.sy","level":"story","name":"Sy","why":"w","domain":"building","status":"built","placements":[{"framework":"delivery","parent":"feature.f"},{"framework":"story-map","parent":"step.st"}]}', 'r');
  assert (select count(*) from knowledge.node_parents where node = 'story.sy') = 2, 'a story is not placed in both frameworks';
  assert pg_temp.refused($q$select knowledge.put_node('{"slug":"story.bad","level":"story","name":"X","why":"w","domain":"building","status":"idea","placements":[{"framework":"story-map","parent":"activity.a"}]}', 'r')$q$) is not null,
    'a story under an activity (two levels up) was accepted';
end $$;

-- test: tree of an old id returns both trees and lists gaps
do $$
declare
  t jsonb;
begin
  perform knowledge.put_node('{"slug":"story-map.m","level":"story-map","name":"M","why":"w","domain":"building","status":"live","placements":[{"framework":"story-map"}]}', 'r');
  perform knowledge.put_node('{"slug":"activity.a","level":"activity","name":"A","why":"w","domain":"building","status":"live","placements":[{"framework":"story-map","parent":"story-map.m"}]}', 'r');
  perform knowledge.put_node('{"slug":"step.st","level":"step","name":"St","why":"w","domain":"building","status":"live","placements":[{"framework":"story-map","parent":"activity.a"}]}', 'r');
  perform knowledge.put_node('{"slug":"story.sy","level":"story","name":"Sy","why":"w","domain":"building","status":"built","placements":[{"framework":"delivery","parent":"feature.f"},{"framework":"story-map","parent":"step.st"}]}', 'r');
  perform knowledge.put_node('{"slug":"feature.nowhy","level":"feature","name":"NW","domain":"building","status":"idea","placements":[{"framework":"delivery","parent":"epic.e"}]}', 'r');
  t := knowledge.tree('F076');
  assert t->'matched' @> '["feature.f"]', format('F076 did not find its feature: %s', t);
  assert t->'frameworks' ? 'delivery' and t->'frameworks' ? 'opportunity-tree',
    format('tree(F076) did not return both trees: %s', t->'frameworks');
  assert (select count(*) from jsonb_array_elements(t->'frameworks'->'opportunity-tree') n where n->>'slug' in ('outcome.o', 'opportunity.p', 'solution.s')) = 3,
    'the opportunity tree path is not whole';
  assert (select count(*) from jsonb_array_elements(t->'frameworks'->'delivery') n where n->>'slug' in ('strategic-theme.t', 'epic.e', 'feature.f', 'story.sy')) = 4,
    'the delivery path up and children down are not whole';
  assert (select count(*) from jsonb_array_elements(t->'frameworks'->'story-map') n where n->>'slug' in ('story-map.m', 'activity.a', 'step.st', 'story.sy')) = 4,
    'the story map path of a child story is missing';
  assert t->'serves' @> '[{"from":"feature.f","to":"solution.s"}]', 'the serves link is missing';
  t := knowledge.tree('epic.e');
  assert exists (select 1 from jsonb_array_elements(t->'gaps') g where g->>'slug' = 'feature.nowhy' and g->>'gap' = 'why'), 'a node with no why is not a gap';
  assert exists (select 1 from jsonb_array_elements(t->'gaps') g where g->>'slug' = 'feature.nowhy' and g->>'gap' = 'serves'), 'a feature serving nothing is not a gap';
  assert knowledge.tree('nothing.here') is null, 'an unknown ref returned a tree';
end $$;

-- test: only the PM's key writes, a department key writes only its own domain, and no key writes nothing
do $$
begin
  perform pg_temp.act('build');
  assert pg_temp.refused($q$select knowledge.put_guide('{"slug":"rule.x","kind":"rule","name":"X","text":"t","why":"w","status":"live","holds":"always","domain":"finance"}', 'r')$q$) ~* 'domain',
    'a building key wrote a finance record';
  perform knowledge.put_guide('{"slug":"rule.y","kind":"rule","name":"Y","text":"t","why":"w","status":"live","holds":"always","domain":"building"}', 'own domain');
  perform set_config('knowledge.key', '', true);
  assert pg_temp.refused($q$select knowledge.put_guide('{"slug":"rule.z","kind":"rule","name":"Z","text":"t","why":"w","status":"live","holds":"always","domain":"building"}', 'r')$q$) is not null,
    'a write with no key was accepted';
end $$;

-- test: legal records are readable only with legal access
do $$
begin
  perform knowledge.put_guide('{"slug":"rule.lawful","kind":"rule","name":"L","text":"t","why":"w","status":"live","holds":"always","domain":"legal"}', 'r');
  perform pg_temp.act('build');
  assert (select count(*) from knowledge.guides where slug = 'rule.lawful') = 0, 'a building key read a legal guide';
  perform pg_temp.act('law');
  assert (select count(*) from knowledge.guides where slug = 'rule.lawful') = 1, 'a legal key could not read a legal guide';
  perform pg_temp.act('ops');
  assert (select count(*) from knowledge.guides where slug = 'rule.lawful') = 1, 'the PM could not read a legal guide';
end $$;

-- test: a record is changed with a reason, every version is kept, nothing is deleted, and an identical load changes nothing
do $$
declare
  r jsonb;
begin
  perform knowledge.put_guide('{"slug":"guideline.g","kind":"guideline","name":"G","text":"one","why":"w","status":"live","holds":"for-now","domain":"building"}', 'first');
  r := knowledge.put_guide('{"slug":"guideline.g","kind":"guideline","name":"G","text":"one","why":"w","status":"live","holds":"for-now","domain":"building"}', 'again');
  assert r->>'result' = 'same', format('an identical put was not a no-op: %s', r);
  r := knowledge.put_guide('{"slug":"guideline.g","kind":"guideline","name":"G","text":"two","why":"w","status":"live","holds":"for-now","domain":"building"}', 'change');
  assert (r->>'version')::int = 2, 'a change did not make version 2';
  assert (select count(*) from knowledge.v2_history where slug = 'guideline.g') = 2, 'versions are not kept';
  assert pg_temp.refused($q$delete from knowledge.guides where slug = 'guideline.g'$q$) is not null, 'a guide was deleted';
  assert pg_temp.refused($q$select knowledge.put_guide('{"slug":"guideline.g","kind":"guideline","name":"G","text":"three","why":"w","status":"live","holds":"for-now","domain":"building"}', '')$q$) is not null,
    'a change with no reason was accepted';
  assert pg_temp.refused($q$select knowledge.put_guide('{"slug":"guideline.h","kind":"guideline","name":"G","text":"t","why":"w","status":"live","holds":"sometimes","domain":"building"}', 'r')$q$) is not null,
    'holds other than always or for-now was accepted';
  assert pg_temp.refused($q$select knowledge.put_guide('{"slug":"rule.h","kind":"guideline","name":"G","text":"t","why":"w","status":"live","holds":"always","domain":"building"}', 'r')$q$) ~* 'slug',
    'a guide slug that does not start with its kind was accepted';
end $$;

-- test: guides and concepts are read and searched, with links both ways
do $$
begin
  perform knowledge.put_guide('{"slug":"principle.p","kind":"principle","name":"P","text":"People choose","why":"w","status":"pm-reviewed","domain":"building"}', 'r');
  perform knowledge.put_guide('{"slug":"guideline.q","kind":"guideline","name":"Q","text":"Owners choose who sees","why":"w","status":"live","holds":"always","domain":"building","was":["D-1"]}', 'r');
  perform knowledge.put_concept('{"slug":"concept.page","name":"Page","text":"A place","why":"w","status":"live","domain":"building","other_names":["group"],"broader":[],"narrower":[]}', 'r');
  perform knowledge.put_edge('guideline.q', 'principle.p', 'serves', 'r');
  perform knowledge.put_edge('concept.page', 'principle.p', 'relates', 'r');
  assert (select count(*) from knowledge.find_guides('choose')) = 2, 'search did not find both guides by words';
  assert (select count(*) from knowledge.find_guides('D-1')) = 1, 'search did not find a guide by its old id';
  assert (select count(*) from knowledge.find_concepts('group')) = 1, 'search did not find a concept by its other name';
  assert (knowledge.guide('principle.p')->'links') @> '[{"from":"guideline.q","rel":"serves"}]', 'a guide does not show what serves it';
  assert knowledge.guide('nothing.here') is null, 'an unknown guide returned something';
  assert pg_temp.refused($q$select knowledge.put_edge('guideline.q', 'principle.missing', 'serves', 'r')$q$) is not null, 'a link to a missing slug was accepted';
  assert pg_temp.refused($q$select knowledge.put_edge('guideline.q', 'principle.p', 'loves', 'r')$q$) is not null, 'an unknown link kind was accepted';
end $$;

-- test: the login reaches the new tables only through row-level security and the functions
do $$
begin
  assert pg_temp.refused($q$insert into knowledge.guides (slug) values ('x')$q$) is not null, 'the login wrote a table directly';
  assert not has_table_privilege('anon', 'knowledge.guides', 'select') and not has_table_privilege('authenticated', 'knowledge.nodes', 'select'),
    'an app role can read the new tables';
end $$;

-- test: a record cannot be taken over by moving it to another domain, and re-parenting is a change that leaves a version
do $$
declare
  r jsonb;
begin
  perform knowledge.put_guide('{"slug":"rule.secret","kind":"rule","name":"S","text":"t","why":"w","status":"live","holds":"always","domain":"legal"}', 'r');
  perform pg_temp.act('build');
  assert pg_temp.refused($q$select knowledge.put_guide('{"slug":"rule.secret","kind":"rule","name":"S","text":"t","why":"w","status":"live","holds":"always","domain":"building"}', 'move')$q$) is not null,
    'a building key moved a legal guide into building';
  perform pg_temp.act('ops');
  assert (select domain from knowledge.guides where slug = 'rule.secret') = 'legal', 'the legal guide moved';
  perform knowledge.put_guide('{"slug":"rule.fin","kind":"rule","name":"S","text":"t","why":"w","status":"live","holds":"always","domain":"finance"}', 'r');
  perform pg_temp.act('build');
  assert pg_temp.refused($q$select knowledge.put_guide('{"slug":"rule.fin","kind":"rule","name":"S","text":"t","why":"w","status":"live","holds":"always","domain":"building"}', 'move')$q$) is not null,
    'a building key took a finance guide into its own domain';
  perform pg_temp.act('ops');
  perform knowledge.put_node('{"slug":"outcome.o2","level":"outcome","name":"O","why":"w","domain":"building","status":"approved","placements":[{"framework":"opportunity-tree"}]}', 'r');
  perform knowledge.put_node('{"slug":"opportunity.a","level":"opportunity","name":"A","why":"w","domain":"building","status":"approved","placements":[{"framework":"opportunity-tree","parent":"outcome.o"}]}', 'r');
  r := knowledge.put_node('{"slug":"opportunity.a","level":"opportunity","name":"A","why":"w","domain":"building","status":"approved","placements":[{"framework":"opportunity-tree","parent":"outcome.o2"}]}', 'move parent');
  assert r->>'result' = 'changed' and (r->>'version')::int = 2, format('re-parenting was not a change: %s', r);
  assert (select parent from knowledge.node_parents where node = 'opportunity.a') = 'outcome.o2', 'the parent did not change';
  assert (select count(*) from knowledge.v2_history where slug = 'opportunity.a') = 2, 're-parenting left no version';
end $$;

-- test: (#1612) words match each on its own, in any order, ranked by how many match, slug or name first; one word as before
do $$
declare
  s text[];
begin
  perform knowledge.put_guide('{"slug":"guideline.three-strikes","kind":"guideline","name":"Three strikes","text":"Repeat report misuse","why":"w","status":"live","holds":"for-now","domain":"trust-and-safety"}', 'r');
  perform knowledge.put_guide('{"slug":"guideline.end-time","kind":"guideline","name":"End time","text":"An event can end","why":"three is plenty","status":"live","holds":"for-now","domain":"building"}', 'r');
  perform knowledge.put_guide('{"slug":"guideline.footer","kind":"guideline","name":"Footer","text":"Links at the bottom","why":"strikes a balance","status":"live","holds":"for-now","domain":"building"}', 'r');
  perform knowledge.put_guide('{"slug":"guideline.other","kind":"guideline","name":"Other","text":"three strikes is in the text","why":"w","status":"live","holds":"for-now","domain":"building"}', 'r');
  select array_agg(slug) into s from knowledge.find_guides('three strikes');
  assert s[1:2] = array['guideline.three-strikes', 'guideline.other'], format('both words, in the name first, did not lead: %s', s);
  assert s @> array['guideline.end-time', 'guideline.footer'], format('a record with one of the words was missed: %s', s);
  assert (select array_agg(slug) from knowledge.find_guides('strikes three')) @> s, 'word order changed what was found';
  assert (select slug from knowledge.find_guides('footer balance') limit 1) = 'guideline.footer', 'words in two fields of one record did not rank it first';
  assert (select count(*) from knowledge.find_guides('zzzz qqqq')) = 0, 'words found nowhere matched something';
  assert (select array_agg(slug order by slug) from knowledge.find_guides('plenty')) = array['guideline.end-time'], 'one word stopped matching as before';
  perform knowledge.put_concept('{"slug":"concept.market-day","name":"Market day","text":"When vendors gather","why":"w","status":"live","domain":"building","other_names":["farmers market"],"broader":[],"narrower":[]}', 'r');
  assert (select slug from knowledge.find_concepts('vendors farmers') limit 1) = 'concept.market-day', 'concept search by two words in two fields found nothing';
end $$;
