-- #1583 — delete the old knowledge store. The PM said "delete the old store
-- now" on 2026-12-05; its tables are exported to the private socialus-legal
-- repo (knowledge-backup/2026-12-04, verified), and the new store (#1558,
-- 20261204120000_knowledge_v2.sql) is live.
--
-- ONE-WAY: this drops the old store's data. The tables go with CASCADE, because
-- a few old functions take a table's row type (knowledge.records, knowledge.placements)
-- and cannot be dropped first; so the last block checks that every function and table
-- the new store runs on is still there, and fails the migration if one is not.
-- Functions are dropped without CASCADE.
--
-- KEPT, because the new store and the MCP route still run on them:
--   tables     agents (keys), departments, settings (the department-limits switch),
--              and every table the v2 migration made
--   functions  _agent, _writer, has_key, is_operator, whoami, add_agent, revoke_agent,
--              _check_departments, department_limits_on, set_department_limits, legal_access,
--              and v2's own (put_*, guide, concept, find_*, tree, _v2_*)
--   the knowledge_store login and its schema grants
--
-- The list below is what production held on 2026-12-05 (read-only check):
-- 24 tables, 3 views, 128 functions (12 sequences go with their tables).
-- Tests: supabase/tests/knowledge_old_store_gone.sql.

-- Views first (they read the tables below).
drop view knowledge.conditions;
drop view knowledge.current_placements;
drop view knowledge.current_theme_journeys;

-- Tables. Their triggers, policies, owned sequences and the functions that take
-- their row type go with them.
drop table
  knowledge.announcements, knowledge.area_words, knowledge.concept_events, knowledge.concept_names,
  knowledge.concerns, knowledge.experiment_terms, knowledge.history, knowledge.kinds, knowledge.link_types,
  knowledge.links, knowledge.live_state, knowledge.live_state_taken, knowledge.map_decisions,
  knowledge.map_proposals, knowledge.placements, knowledge.records, knowledge.refs, knowledge.refusals,
  knowledge.routines, knowledge.run_terms, knowledge.shipped, knowledge.sightings, knowledge.theme_journeys,
  knowledge.unanswered
cascade;

-- The rest of the functions, by name (every overload), none with CASCADE.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
     where p.pronamespace = 'knowledge'::regnamespace
       and p.proname = any (array[
         '_append_only', '_capabilities_before', '_capability_links', '_changes_link', '_check_problem', '_concept_links',
         '_concept_rows_check', '_concept_writer', '_concepts_before', '_condition_links', '_condition_status',
         '_conditions_before', '_context', '_evidence_problem', '_features_to_members', '_first_suggester',
         '_history_append_only', '_idea_words', '_is_map_kind', '_journey_of', '_map_below', '_map_beside', '_map_line',
         '_map_parent_kind', '_map_path', '_map_propose', '_map_reorder', '_map_writer', '_maps_before', '_maps_to_members',
         '_move', '_next_id', '_next_place', '_open_questions', '_outcomes', '_own_call', '_parked_reason', '_placed_on',
         '_plan_links', '_plan_problem', '_plan_writer', '_plans_before', '_pm_key', '_pm_rule_guard', '_practice_of',
         '_practices_before', '_records_before', '_records_history', '_refuse', '_retired_needs_newer', '_run_check',
         '_run_links', '_runs_before', '_shipped_state', '_sight', '_slice_line', '_stamp', '_takes_problem',
         '_themes_before', '_unmet_leaves', '_withdrawn_included',
         'add_ref', 'add_slice', 'announce', 'areas_for', 'as_of', 'built', 'can_see', 'capabilities', 'chain',
         'concept_drift', 'concept_event', 'concept_timeline', 'concepts_returned', 'condition_status', 'confirm', 'decide',
         'drop_idea', 'feature_built', 'find_concept', 'fit', 'fit_rules', 'history_of', 'how', 'is_parked', 'left_out_due',
         'link', 'link_pr', 'live_state', 'log_sighting', 'log_unanswered', 'map_decide', 'map_item', 'map_move', 'map_of',
         'map_place', 'map_propose', 'map_retake', 'map_slice', 'move_slice', 'name_concept', 'place', 'plan_as_of',
         'plan_changes', 'plan_version', 'practice_upkeep', 'precedents_of', 'record', 'record_as_of', 'record_run',
         'record_shipped', 'replan', 'retire', 'revise', 'roadmap', 'routine_for', 'run_history', 'run_upkeep',
         'set_capability', 'set_condition', 'set_experiment_terms', 'set_live_state', 'set_routine', 'set_settled', 'theme',
         'theme_journey', 'theme_of', 'themes_for'
       ])
  loop
    execute 'drop function ' || f.sig;
  end loop;
end $$;

-- What is left in the schema is exactly what the new store runs on.
do $$
declare
  extra text;
begin
  select string_agg(c.relname, ', ') into extra
    from pg_class c
   where c.relnamespace = 'knowledge'::regnamespace and c.relkind in ('r', 'v', 'm', 'S')
     and c.relname <> all (array[
       'agents', 'departments', 'settings',
       'asks', 'concepts', 'domains', 'edge_kinds', 'edges', 'frameworks', 'guides', 'levels', 'node_parents', 'nodes', 'slugs', 'v2_history'
     ]);
  if extra is not null then raise exception 'The old store left tables behind: %', extra; end if;

  select string_agg(p.proname, ', ') into extra
    from pg_proc p
   where p.pronamespace = 'knowledge'::regnamespace
     and p.proname <> all (array[
       '_agent', '_writer', 'has_key', 'is_operator', 'whoami', 'add_agent', 'revoke_agent', '_check_departments',
       'department_limits_on', 'set_department_limits', 'legal_access',
       '_v2_append_only', '_v2_arr', '_v2_known', '_v2_log', '_v2_no_delete', '_v2_slug', '_v2_writer',
       'put_ask', 'put_concept', 'put_edge', 'put_guide', 'put_node', 'guide', 'concept', 'find_guides', 'find_concepts', 'tree'
     ]);
  if extra is not null then raise exception 'The old store left functions behind: %', extra; end if;

  -- And nothing the new store runs on went with the CASCADE above.
  select string_agg(n, ', ') into extra
    from unnest(array[
      '_agent', '_writer', 'has_key', 'is_operator', 'whoami', 'add_agent', 'revoke_agent', '_check_departments',
      'department_limits_on', 'set_department_limits', 'legal_access',
      '_v2_append_only', '_v2_arr', '_v2_known', '_v2_log', '_v2_no_delete', '_v2_slug', '_v2_writer',
      'put_ask', 'put_concept', 'put_edge', 'put_guide', 'put_node', 'guide', 'concept', 'find_guides', 'find_concepts', 'tree'
    ]) n
   where not exists (select 1 from pg_proc p where p.pronamespace = 'knowledge'::regnamespace and p.proname = n);
  if extra is not null then raise exception 'The drop took functions the new store needs: %', extra; end if;

  select string_agg(n, ', ') into extra
    from unnest(array['agents', 'departments', 'settings', 'asks', 'concepts', 'domains', 'edge_kinds', 'edges', 'frameworks', 'guides', 'levels', 'node_parents', 'nodes', 'slugs', 'v2_history']) n
   where to_regclass('knowledge.' || n) is null;
  if extra is not null then raise exception 'The drop took tables the new store needs: %', extra; end if;
end $$;
