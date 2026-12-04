-- #1558 — knowledge store v2, built beside the old one: guides (principle,
-- guideline, rule, practice), concepts, planning trees, asks, each with a
-- domain. Empty tables and the functions that fill them; nothing is loaded
-- here (the loader, scripts/knowledge/v2-load.ts, does that), and no old table
-- or function changes.
--
-- Same schema, same login, same keys as the old store: the new names do not
-- clash with the old ones, and the old tables are dropped later (#1583), so
-- nothing is renamed afterwards.
--
-- Model: socialus-plan product/systems/planning-trees.md. A framework is data
-- (its levels in order); a node is `<level>.<words>` and sits in a framework
-- under a parent exactly one level up. A story sits in two (delivery and
-- story-map), one parent in each. `serves` links tie a delivery node to an
-- opportunity-tree node. Every record carries a `domain` (who owns it); the
-- PM's key edits every domain for now, a department key only its own, and
-- legal records are read only with legal access.
--
-- What it refuses on write: a parent not exactly one level up in the same
-- framework; a node below the top with no parent (a top node takes none); a
-- slug whose prefix is not its level or kind; a record with no domain or an
-- unknown one; a change with no reason; any delete. Every change writes a full
-- copy to v2_history. Tests: supabase/tests/knowledge_v2.sql.

create table knowledge.domains (
  slug text primary key check (slug ~ '^[a-z][a-z-]*[a-z]$'),
  name text not null
);
insert into knowledge.domains (slug, name) values
  ('building', 'Building'), ('finance', 'Finance'), ('telemetry-and-bugs', 'Telemetry and bugs'),
  ('communications', 'Communications'), ('trust-and-safety', 'Trust and safety'), ('legal', 'Legal'),
  ('design', 'Design'), ('marketing', 'Marketing');

create table knowledge.frameworks (
  slug   text primary key,
  name   text not null,
  source text
);
create table knowledge.levels (
  framework text not null references knowledge.frameworks (slug),
  level     text not null check (level ~ '^[a-z][a-z-]*[a-z]$'),
  rank      integer not null check (rank > 0),
  name      text not null,
  primary key (framework, level)
);
insert into knowledge.frameworks (slug, name, source) values
  ('opportunity-tree', 'Opportunity Solution Tree', 'Teresa Torres, Continuous Discovery Habits'),
  ('delivery',         'Themes, epics, features, stories', 'SAFe portfolio and program levels'),
  ('story-map',        'Story map', 'Jeff Patton, User Story Mapping');
insert into knowledge.levels (framework, level, rank, name) values
  ('opportunity-tree', 'outcome', 1, 'Outcome'), ('opportunity-tree', 'opportunity', 2, 'Opportunity'),
  ('opportunity-tree', 'solution', 3, 'Solution'), ('opportunity-tree', 'assumption-test', 4, 'Assumption test'),
  ('delivery', 'strategic-theme', 1, 'Strategic theme'), ('delivery', 'epic', 2, 'Epic'),
  ('delivery', 'feature', 3, 'Feature'), ('delivery', 'story', 4, 'Story'),
  ('story-map', 'story-map', 1, 'Story map'), ('story-map', 'activity', 2, 'Activity'),
  ('story-map', 'release-slice', 2, 'Release slice'), ('story-map', 'step', 3, 'Step'),
  ('story-map', 'story', 4, 'Story');

create table knowledge.edge_kinds (slug text primary key);
insert into knowledge.edge_kinds (slug) values
  ('serves'), ('kind-of'), ('has'), ('part-of'), ('relates'), ('story_map'), ('release_slice'), ('depends_on');

-- Every slug in the new store, once, whatever it names.
create table knowledge.slugs (
  slug   text primary key check (slug ~ '^[a-z][a-z0-9-]*\.[a-z0-9][a-z0-9.-]*$'),
  type   text not null check (type in ('guide', 'concept', 'node', 'ask')),
  domain text not null references knowledge.domains (slug)
);

create table knowledge.guides (
  slug       text primary key references knowledge.slugs (slug),
  kind       text not null check (kind in ('principle', 'guideline', 'rule', 'practice')),
  name       text,
  text       text not null check (btrim(text) <> ''),
  why        text,
  domain     text not null references knowledge.domains (slug),
  status     text not null check (status in ('live', 'pm-reviewed', 'provisional', 'draft', 'needs-copywriter', 'proposed', 'retired')),
  holds      text check (holds in ('always', 'for-now')),
  until      text,
  was        text[] not null default '{}',
  check_by   text,
  extra      jsonb not null default '{}',
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guides_until_only_for_now check (until is null or holds = 'for-now')
);
create table knowledge.concepts (
  slug        text primary key references knowledge.slugs (slug),
  name        text,
  text        text not null check (btrim(text) <> ''),
  why         text,
  domain      text not null references knowledge.domains (slug),
  status      text not null check (status in ('live', 'under-review', 'not-built', 'deferred', 'idea', 'provisional', 'proposed', 'retired')),
  holds       text check (holds in ('always', 'for-now')),
  until       text,
  other_names text[] not null default '{}',
  broader     text[] not null default '{}',
  narrower    text[] not null default '{}',
  schema_org  text,
  was         text[] not null default '{}',
  extra       jsonb not null default '{}',
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table knowledge.nodes (
  slug       text primary key references knowledge.slugs (slug),
  level      text not null,
  name       text not null,
  text       text,
  why        text,
  domain     text not null references knowledge.domains (slug),
  status     text not null check (status in ('idea', 'planned', 'ruled', 'approved', 'live', 'building', 'built', 'later', 'dropped')),
  built      text check (built in ('built', 'part-built', 'not-built')),
  was        text[] not null default '{}',
  code_area  text[] not null default '{}',
  extra      jsonb not null default '{}',
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table knowledge.node_parents (
  node      text not null references knowledge.nodes (slug),
  framework text not null references knowledge.frameworks (slug),
  parent    text references knowledge.nodes (slug),
  primary key (node, framework),
  check (parent is distinct from node)
);
create index node_parents_parent on knowledge.node_parents (parent);
create table knowledge.edges (
  from_slug text not null references knowledge.slugs (slug),
  to_slug   text not null references knowledge.slugs (slug),
  rel       text not null references knowledge.edge_kinds (slug),
  person    text not null,
  agent     text not null,
  created_at timestamptz not null default now(),
  primary key (from_slug, to_slug, rel),
  check (from_slug <> to_slug)
);
create index edges_to on knowledge.edges (to_slug, rel);
create table knowledge.asks (
  slug    text primary key references knowledge.slugs (slug),
  text    text not null check (btrim(text) <> ''),
  about   text[] not null default '{}',
  domain  text not null references knowledge.domains (slug),
  status  text not null default 'open' check (status in ('open', 'answered')),
  extra   jsonb not null default '{}',
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table knowledge.v2_history (
  slug     text not null,
  version  integer not null,
  snapshot jsonb not null,
  person   text not null,
  agent    text not null,
  reason   text not null check (btrim(reason) <> ''),
  at       timestamptz not null default clock_timestamp(),
  primary key (slug, version)
);

-- Nothing is deleted or truncated; history and links are append-only.
create function knowledge._v2_no_delete() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception '% is never deleted or truncated; change its status instead.', tg_table_name using errcode = 'restrict_violation';
end $$;
create function knowledge._v2_append_only() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only.', tg_table_name using errcode = 'restrict_violation';
end $$;
create trigger guides_no_delete before delete on knowledge.guides for each row execute function knowledge._v2_no_delete();
create trigger concepts_no_delete before delete on knowledge.concepts for each row execute function knowledge._v2_no_delete();
create trigger nodes_no_delete before delete on knowledge.nodes for each row execute function knowledge._v2_no_delete();
create trigger asks_no_delete before delete on knowledge.asks for each row execute function knowledge._v2_no_delete();
create trigger slugs_no_delete before delete on knowledge.slugs for each row execute function knowledge._v2_no_delete();
create trigger guides_no_truncate before truncate on knowledge.guides for each statement execute function knowledge._v2_no_delete();
create trigger concepts_no_truncate before truncate on knowledge.concepts for each statement execute function knowledge._v2_no_delete();
create trigger nodes_no_truncate before truncate on knowledge.nodes for each statement execute function knowledge._v2_no_delete();
create trigger v2_history_append_only before update or delete on knowledge.v2_history for each row execute function knowledge._v2_append_only();
create trigger edges_append_only before update or delete on knowledge.edges for each row execute function knowledge._v2_append_only();

-- ---------------------------------------------------------------------------
-- Who may read and write. Legal records are read only by a key that holds
-- legal access in the agents table itself (the PM's key, or a legal
-- department key): the department-limits switch, which makes every key an
-- operator while off, never opens legal records.

create function knowledge.legal_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select a.operator or 'legal' = any (a.departments)
      from knowledge.agents a
     where a.key_hash = encode(sha256(convert_to(nullif(current_setting('knowledge.key', true), ''), 'UTF8')), 'hex')
       and a.revoked_at is null), false)
$$;

create function knowledge._v2_writer(p_domain text, p_reason text) returns knowledge.agents
language plpgsql stable security definer set search_path = '' as $$
declare
  w knowledge.agents := knowledge._writer();
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Every change gives a reason.' using errcode = 'check_violation';
  end if;
  if coalesce(p_domain, '') = '' then
    raise exception 'Every record has a domain (who owns it).' using errcode = 'not_null_violation';
  end if;
  if not exists (select 1 from knowledge.domains d where d.slug = p_domain) then
    raise exception 'No such domain: %. A new domain is a new row in knowledge.domains.', p_domain using errcode = 'foreign_key_violation';
  end if;
  if not w.operator and p_domain <> all (w.departments) then
    raise exception 'This key edits only its own domains; % is not one of them.', p_domain using errcode = 'insufficient_privilege';
  end if;
  if p_domain = 'legal' and not w.operator and not ('legal' = any (w.departments)) then
    raise exception 'Legal records need legal access.' using errcode = 'insufficient_privilege';
  end if;
  return w;
end $$;

-- Rejects a field the function does not know, so a typo is never stored.
create function knowledge._v2_known(p jsonb, p_allowed text[]) returns void
language plpgsql immutable set search_path = '' as $$
declare extra text;
begin
  select string_agg(k, ', ') into extra from jsonb_object_keys(p) k where k <> all (p_allowed);
  if extra is not null then
    raise exception 'No such field: %.', extra using errcode = 'undefined_column';
  end if;
end $$;

create function knowledge._v2_arr(p jsonb, p_key text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> p_key, '[]'::jsonb)) x), '{}')
$$;

-- One slug, once: registers it, or checks it is still the same kind of thing.
create function knowledge._v2_slug(p_slug text, p_type text, p_domain text, p_prefix text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w knowledge.agents := knowledge._writer();
  was_domain text;
begin
  -- Moving a record to another domain needs the right to the one it leaves, and legal access for anything into or out of legal.
  select domain into was_domain from knowledge.slugs where slug = p_slug;
  if was_domain is not null and was_domain <> p_domain then
    if not w.operator and was_domain <> all (w.departments) then
      raise exception 'This key may not change a record in another domain.' using errcode = 'insufficient_privilege';
    end if;
    if (was_domain = 'legal' or p_domain = 'legal') and not knowledge.legal_access() then
      raise exception 'Moving a record into or out of legal needs legal access.' using errcode = 'insufficient_privilege';
    end if;
  end if;
  if p_slug is null or left(p_slug, length(p_prefix) + 1) <> p_prefix || '.' then
    raise exception 'The slug % must start with "%." (its kind or level).', p_slug, p_prefix using errcode = 'check_violation';
  end if;
  insert into knowledge.slugs (slug, type, domain) values (p_slug, p_type, p_domain)
  on conflict (slug) do update set domain = excluded.domain where knowledge.slugs.type = p_type;
  if (select type from knowledge.slugs where slug = p_slug) <> p_type then
    raise exception 'The slug % is already a %.', p_slug, (select type from knowledge.slugs where slug = p_slug) using errcode = 'unique_violation';
  end if;
end $$;

create function knowledge._v2_log(p_slug text, p_version integer, p_row jsonb, p_w knowledge.agents, p_reason text) returns void
language sql security definer set search_path = '' as $$
  insert into knowledge.v2_history (slug, version, snapshot, person, agent, reason) values (p_slug, p_version, p_row, p_w.person, p_w.name, p_reason)
$$;

-- ---------------------------------------------------------------------------
-- Writes. Each takes the record as json and a reason, and answers
-- {slug, result: created | changed | same, version}. A second identical call
-- changes nothing, so a load can be re-run.

create function knowledge.put_guide(p jsonb, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  w knowledge.agents;
  old_row jsonb;
  new_row jsonb;
  v integer;
begin
  perform knowledge._v2_known(p, array['slug', 'kind', 'name', 'text', 'why', 'domain', 'status', 'holds', 'until', 'was', 'check', 'extra']);
  w := knowledge._v2_writer(p ->> 'domain', p_reason);
  perform knowledge._v2_slug(p ->> 'slug', 'guide', p ->> 'domain', p ->> 'kind');
  new_row := jsonb_build_object('slug', p ->> 'slug', 'kind', p ->> 'kind', 'name', p ->> 'name', 'text', p ->> 'text', 'why', p ->> 'why',
    'domain', p ->> 'domain', 'status', p ->> 'status', 'holds', p ->> 'holds', 'until', p ->> 'until',
    'was', to_jsonb(knowledge._v2_arr(p, 'was')), 'check_by', p ->> 'check', 'extra', coalesce(p -> 'extra', '{}'::jsonb));
  select to_jsonb(g) - 'version' - 'created_at' - 'updated_at' into old_row from knowledge.guides g where g.slug = p ->> 'slug';
  if old_row = new_row then
    return jsonb_build_object('slug', p ->> 'slug', 'result', 'same', 'version', (select version from knowledge.guides where slug = p ->> 'slug'));
  end if;
  if old_row is null then
    insert into knowledge.guides (slug, kind, name, text, why, domain, status, holds, until, was, check_by, extra)
    values (p ->> 'slug', p ->> 'kind', p ->> 'name', p ->> 'text', p ->> 'why', p ->> 'domain', p ->> 'status', p ->> 'holds', p ->> 'until',
            knowledge._v2_arr(p, 'was'), p ->> 'check', coalesce(p -> 'extra', '{}'::jsonb))
    returning version into v;
  else
    update knowledge.guides set kind = p ->> 'kind', name = p ->> 'name', text = p ->> 'text', why = p ->> 'why', domain = p ->> 'domain',
           status = p ->> 'status', holds = p ->> 'holds', until = p ->> 'until', was = knowledge._v2_arr(p, 'was'),
           check_by = p ->> 'check', extra = coalesce(p -> 'extra', '{}'::jsonb), version = version + 1, updated_at = now()
     where slug = p ->> 'slug' returning version into v;
  end if;
  perform knowledge._v2_log(p ->> 'slug', v, new_row, w, p_reason);
  return jsonb_build_object('slug', p ->> 'slug', 'result', case when old_row is null then 'created' else 'changed' end, 'version', v);
end $$;

create function knowledge.put_concept(p jsonb, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  w knowledge.agents;
  old_row jsonb;
  new_row jsonb;
  v integer;
begin
  perform knowledge._v2_known(p, array['slug', 'name', 'text', 'why', 'domain', 'status', 'holds', 'until', 'other_names', 'broader', 'narrower', 'schema_org', 'was', 'extra']);
  w := knowledge._v2_writer(p ->> 'domain', p_reason);
  perform knowledge._v2_slug(p ->> 'slug', 'concept', p ->> 'domain', 'concept');
  new_row := jsonb_build_object('slug', p ->> 'slug', 'name', p ->> 'name', 'text', p ->> 'text', 'why', p ->> 'why', 'domain', p ->> 'domain',
    'status', p ->> 'status', 'holds', p ->> 'holds', 'until', p ->> 'until', 'other_names', to_jsonb(knowledge._v2_arr(p, 'other_names')),
    'broader', to_jsonb(knowledge._v2_arr(p, 'broader')), 'narrower', to_jsonb(knowledge._v2_arr(p, 'narrower')), 'schema_org', p ->> 'schema_org',
    'was', to_jsonb(knowledge._v2_arr(p, 'was')), 'extra', coalesce(p -> 'extra', '{}'::jsonb));
  select to_jsonb(c) - 'version' - 'created_at' - 'updated_at' into old_row from knowledge.concepts c where c.slug = p ->> 'slug';
  if old_row = new_row then
    return jsonb_build_object('slug', p ->> 'slug', 'result', 'same', 'version', (select version from knowledge.concepts where slug = p ->> 'slug'));
  end if;
  if old_row is null then
    insert into knowledge.concepts (slug, name, text, why, domain, status, holds, until, other_names, broader, narrower, schema_org, was, extra)
    values (p ->> 'slug', p ->> 'name', p ->> 'text', p ->> 'why', p ->> 'domain', p ->> 'status', p ->> 'holds', p ->> 'until',
            knowledge._v2_arr(p, 'other_names'), knowledge._v2_arr(p, 'broader'), knowledge._v2_arr(p, 'narrower'), p ->> 'schema_org',
            knowledge._v2_arr(p, 'was'), coalesce(p -> 'extra', '{}'::jsonb))
    returning version into v;
  else
    update knowledge.concepts set name = p ->> 'name', text = p ->> 'text', why = p ->> 'why', domain = p ->> 'domain', status = p ->> 'status',
           holds = p ->> 'holds', until = p ->> 'until', other_names = knowledge._v2_arr(p, 'other_names'), broader = knowledge._v2_arr(p, 'broader'),
           narrower = knowledge._v2_arr(p, 'narrower'), schema_org = p ->> 'schema_org', was = knowledge._v2_arr(p, 'was'),
           extra = coalesce(p -> 'extra', '{}'::jsonb), version = version + 1, updated_at = now()
     where slug = p ->> 'slug' returning version into v;
  end if;
  perform knowledge._v2_log(p ->> 'slug', v, new_row, w, p_reason);
  return jsonb_build_object('slug', p ->> 'slug', 'result', case when old_row is null then 'created' else 'changed' end, 'version', v);
end $$;

create function knowledge.put_ask(p jsonb, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  w knowledge.agents;
  old_row jsonb;
  new_row jsonb;
  v integer;
begin
  perform knowledge._v2_known(p, array['slug', 'text', 'about', 'domain', 'status', 'extra']);
  w := knowledge._v2_writer(p ->> 'domain', p_reason);
  perform knowledge._v2_slug(p ->> 'slug', 'ask', p ->> 'domain', 'ask');
  new_row := jsonb_build_object('slug', p ->> 'slug', 'text', p ->> 'text', 'about', to_jsonb(knowledge._v2_arr(p, 'about')), 'domain', p ->> 'domain',
    'status', coalesce(p ->> 'status', 'open'), 'extra', coalesce(p -> 'extra', '{}'::jsonb));
  select to_jsonb(a) - 'version' - 'created_at' - 'updated_at' into old_row from knowledge.asks a where a.slug = p ->> 'slug';
  if old_row = new_row then
    return jsonb_build_object('slug', p ->> 'slug', 'result', 'same', 'version', (select version from knowledge.asks where slug = p ->> 'slug'));
  end if;
  if old_row is null then
    insert into knowledge.asks (slug, text, about, domain, status, extra)
    values (p ->> 'slug', p ->> 'text', knowledge._v2_arr(p, 'about'), p ->> 'domain', coalesce(p ->> 'status', 'open'), coalesce(p -> 'extra', '{}'::jsonb))
    returning version into v;
  else
    update knowledge.asks set text = p ->> 'text', about = knowledge._v2_arr(p, 'about'), domain = p ->> 'domain',
           status = coalesce(p ->> 'status', 'open'), extra = coalesce(p -> 'extra', '{}'::jsonb), version = version + 1, updated_at = now()
     where slug = p ->> 'slug' returning version into v;
  end if;
  perform knowledge._v2_log(p ->> 'slug', v, new_row, w, p_reason);
  return jsonb_build_object('slug', p ->> 'slug', 'result', case when old_row is null then 'created' else 'changed' end, 'version', v);
end $$;

-- A node and its places: placements = [{framework, parent}], one per framework
-- it sits in. Each parent must already exist, in the same framework, exactly
-- one level up.
create function knowledge.put_node(p jsonb, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  w knowledge.agents;
  old_row jsonb;
  new_row jsonb;
  v integer;
  pl jsonb;
  my_rank integer;
  top_rank integer;
  par_rank integer;
  fw text;
  par text;
  old_pl jsonb;
  new_pl jsonb;
begin
  perform knowledge._v2_known(p, array['slug', 'level', 'name', 'text', 'why', 'domain', 'status', 'built', 'was', 'code_area', 'extra', 'placements']);
  w := knowledge._v2_writer(p ->> 'domain', p_reason);
  if jsonb_typeof(p -> 'placements') is distinct from 'array' or jsonb_array_length(p -> 'placements') = 0 then
    raise exception 'A node sits in at least one framework: give placements.' using errcode = 'not_null_violation';
  end if;
  perform knowledge._v2_slug(p ->> 'slug', 'node', p ->> 'domain', p ->> 'level');
  for pl in select * from jsonb_array_elements(p -> 'placements') loop
    fw := pl ->> 'framework';
    par := pl ->> 'parent';
    select rank into my_rank from knowledge.levels where framework = fw and level = p ->> 'level';
    if my_rank is null then
      raise exception 'The level % is not in the framework %.', p ->> 'level', fw using errcode = 'foreign_key_violation';
    end if;
    select min(rank) into top_rank from knowledge.levels where framework = fw;
    if par is null then
      if my_rank > top_rank then
        raise exception 'A % in % needs a parent exactly one level up.', p ->> 'level', fw using errcode = 'check_violation';
      end if;
    else
      if my_rank = top_rank then
        raise exception 'A top-level % in % takes no parent.', p ->> 'level', fw using errcode = 'check_violation';
      end if;
      select l.rank into par_rank
        from knowledge.node_parents np
        join knowledge.nodes n on n.slug = np.node
        join knowledge.levels l on l.framework = np.framework and l.level = n.level
       where np.node = par and np.framework = fw;
      if par_rank is null then
        raise exception 'The parent % is not a node in %.', par, fw using errcode = 'foreign_key_violation';
      end if;
      if par_rank <> my_rank - 1 then
        raise exception 'The parent % is not exactly one level up from a % in %.', par, p ->> 'level', fw using errcode = 'check_violation';
      end if;
    end if;
  end loop;
  new_row := jsonb_build_object('slug', p ->> 'slug', 'level', p ->> 'level', 'name', p ->> 'name', 'text', p ->> 'text', 'why', p ->> 'why',
    'domain', p ->> 'domain', 'status', p ->> 'status', 'built', p ->> 'built', 'was', to_jsonb(knowledge._v2_arr(p, 'was')),
    'code_area', to_jsonb(knowledge._v2_arr(p, 'code_area')), 'extra', coalesce(p -> 'extra', '{}'::jsonb));
  select to_jsonb(n) - 'version' - 'created_at' - 'updated_at' into old_row from knowledge.nodes n where n.slug = p ->> 'slug';
  select coalesce(jsonb_agg(jsonb_build_object('framework', np.framework, 'parent', np.parent) order by np.framework), '[]'::jsonb)
    into old_pl from knowledge.node_parents np where np.node = p ->> 'slug';
  select coalesce(jsonb_agg(jsonb_build_object('framework', x ->> 'framework', 'parent', x ->> 'parent') order by x ->> 'framework'), '[]'::jsonb)
    into new_pl from jsonb_array_elements(p -> 'placements') x;
  if old_row is not null and old_row ->> 'level' <> p ->> 'level' then
    raise exception 'A node keeps its level (and so its slug).' using errcode = 'check_violation';
  end if;
  if old_row is null then
    insert into knowledge.nodes (slug, level, name, text, why, domain, status, built, was, code_area, extra)
    values (p ->> 'slug', p ->> 'level', p ->> 'name', p ->> 'text', p ->> 'why', p ->> 'domain', p ->> 'status', p ->> 'built',
            knowledge._v2_arr(p, 'was'), knowledge._v2_arr(p, 'code_area'), coalesce(p -> 'extra', '{}'::jsonb))
    returning version into v;
  elsif old_row is distinct from new_row or old_pl is distinct from new_pl then
    update knowledge.nodes set name = p ->> 'name', text = p ->> 'text', why = p ->> 'why', domain = p ->> 'domain', status = p ->> 'status',
           built = p ->> 'built', was = knowledge._v2_arr(p, 'was'), code_area = knowledge._v2_arr(p, 'code_area'),
           extra = coalesce(p -> 'extra', '{}'::jsonb), version = version + 1, updated_at = now()
     where slug = p ->> 'slug' returning version into v;
  else
    v := (select version from knowledge.nodes where slug = p ->> 'slug');
  end if;
  -- Places: set to exactly those given.
  delete from knowledge.node_parents np where np.node = p ->> 'slug'
    and np.framework <> all (array(select x ->> 'framework' from jsonb_array_elements(p -> 'placements') x));
  for pl in select * from jsonb_array_elements(p -> 'placements') loop
    insert into knowledge.node_parents (node, framework, parent) values (p ->> 'slug', pl ->> 'framework', pl ->> 'parent')
    on conflict (node, framework) do update set parent = excluded.parent;
  end loop;
  if old_row is not distinct from new_row and old_pl is not distinct from new_pl then
    return jsonb_build_object('slug', p ->> 'slug', 'result', 'same', 'version', v);
  end if;
  perform knowledge._v2_log(p ->> 'slug', v, new_row || jsonb_build_object('placements', p -> 'placements'), w, p_reason);
  return jsonb_build_object('slug', p ->> 'slug', 'result', case when old_row is null then 'created' else 'changed' end, 'version', v);
end $$;

create function knowledge.put_edge(p_from text, p_to text, p_rel text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  w knowledge.agents := knowledge._writer();
  d1 text;
  d2 text;
  n integer;
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Every change gives a reason.' using errcode = 'check_violation';
  end if;
  select domain into d1 from knowledge.slugs where slug = p_from;
  select domain into d2 from knowledge.slugs where slug = p_to;
  if d1 is null or d2 is null then
    raise exception 'A link joins two slugs that exist; % is missing.', case when d1 is null then p_from else p_to end using errcode = 'foreign_key_violation';
  end if;
  if not exists (select 1 from knowledge.edge_kinds where slug = p_rel) then
    raise exception 'No such link kind: %. A new kind is a new row in knowledge.edge_kinds.', p_rel using errcode = 'foreign_key_violation';
  end if;
  if not w.operator and d1 <> all (w.departments) then
    raise exception 'This key edits only its own domains; % is not one of them.', d1 using errcode = 'insufficient_privilege';
  end if;
  insert into knowledge.edges (from_slug, to_slug, rel, person, agent) values (p_from, p_to, p_rel, w.person, w.name)
  on conflict do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('from', p_from, 'to', p_to, 'rel', p_rel, 'result', case when n = 1 then 'created' else 'same' end);
end $$;

-- ---------------------------------------------------------------------------
-- Reads. Security invoker: row-level security decides what each key sees.

create function knowledge.guide(p_slug text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'guide', to_jsonb(g),
    'links', coalesce((select jsonb_agg(jsonb_build_object('from', e.from_slug, 'to', e.to_slug, 'rel', e.rel))
                         from knowledge.edges e where e.from_slug = g.slug or e.to_slug = g.slug), '[]'::jsonb))
    from knowledge.guides g where g.slug = p_slug
$$;
create function knowledge.concept(p_slug text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'concept', to_jsonb(c),
    'links', coalesce((select jsonb_agg(jsonb_build_object('from', e.from_slug, 'to', e.to_slug, 'rel', e.rel))
                         from knowledge.edges e where e.from_slug = c.slug or e.to_slug = c.slug), '[]'::jsonb))
    from knowledge.concepts c where c.slug = p_slug
$$;
create function knowledge.find_guides(p_q text, p_domain text default null, p_kind text default null)
returns table (slug text, kind text, name text, text text, status text, holds text, domain text)
language sql stable set search_path = '' as $$
  select g.slug, g.kind, g.name, g.text, g.status, g.holds, g.domain
    from knowledge.guides g
   where (p_domain is null or g.domain = p_domain) and (p_kind is null or g.kind = p_kind)
     and (coalesce(p_q, '') = '' or g.slug ilike '%' || p_q || '%' or g.name ilike '%' || p_q || '%' or g.text ilike '%' || p_q || '%'
          or g.why ilike '%' || p_q || '%' or p_q = any (g.was))
   order by (g.status = 'retired'), g.slug limit 25
$$;
create function knowledge.find_concepts(p_q text, p_domain text default null)
returns table (slug text, name text, text text, status text, domain text, other_names text[])
language sql stable set search_path = '' as $$
  select c.slug, c.name, c.text, c.status, c.domain, c.other_names
    from knowledge.concepts c
   where (p_domain is null or c.domain = p_domain)
     and (coalesce(p_q, '') = '' or c.slug ilike '%' || p_q || '%' or c.name ilike '%' || p_q || '%' or c.text ilike '%' || p_q || '%'
          or p_q = any (c.was) or exists (select 1 from unnest(c.other_names) o where o ilike '%' || p_q || '%'))
   order by c.slug limit 25
$$;

-- The tree around a node, found by slug or by an old id (F076, CO-0002):
-- every framework it or what it serves sits in, path up and children down,
-- the serves links, and the gaps (a node with no why; a feature that serves
-- no opportunity).
create function knowledge.tree(p_ref text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  matched text[];
  members text[];
  fw jsonb;
  srv jsonb;
  gaps jsonb;
begin
  select array_agg(n.slug order by n.slug) into matched from knowledge.nodes n where n.slug = p_ref or p_ref = any (n.was);
  if matched is null then
    return null;
  end if;
  with recursive
  down (slug) as (
    select unnest(matched)
    union
    select np.node from down d join knowledge.node_parents np on np.parent = d.slug),
  nb (slug) as (
    select case when e.from_slug = any (matched) then e.to_slug else e.from_slug end
      from knowledge.edges e
     where e.rel = 'serves' and (e.from_slug = any (matched) or e.to_slug = any (matched))),
  anchors (slug) as (
    select slug from down union select slug from nb where slug in (select slug from knowledge.nodes)),
  up (framework, node, parent) as (
    select np.framework, np.node, np.parent from knowledge.node_parents np where np.node in (select slug from anchors)
    union
    select np.framework, np.node, np.parent from up u join knowledge.node_parents np on np.framework = u.framework and np.node = u.parent)
  select array_agg(distinct node) into members from up;
  select coalesce(jsonb_object_agg(framework, nodes), '{}'::jsonb) into fw from (
    select u.framework,
           jsonb_agg(jsonb_build_object('slug', n.slug, 'level', n.level, 'name', n.name, 'parent', u.parent, 'status', n.status,
                                        'built', n.built, 'matched', n.slug = any (matched)) order by l.rank, n.slug) as nodes
      from (select distinct np.framework, np.node, np.parent from knowledge.node_parents np where np.node = any (members)) u
      join knowledge.nodes n on n.slug = u.node
      join knowledge.levels l on l.framework = u.framework and l.level = n.level
     group by u.framework) x;
  select coalesce(jsonb_agg(jsonb_build_object('from', e.from_slug, 'to', e.to_slug)), '[]'::jsonb) into srv
    from knowledge.edges e where e.rel = 'serves' and (e.from_slug = any (members) or e.to_slug = any (members));
  select coalesce(jsonb_agg(g order by g ->> 'slug', g ->> 'gap'), '[]'::jsonb) into gaps from (
    select jsonb_build_object('slug', n.slug, 'gap', 'why') g from knowledge.nodes n where n.slug = any (members) and coalesce(btrim(n.why), '') = ''
    union all
    select jsonb_build_object('slug', n.slug, 'gap', 'serves') from knowledge.nodes n
     where n.slug = any (members) and n.level = 'feature'
       and not exists (select 1 from knowledge.edges e where e.from_slug = n.slug and e.rel = 'serves')) y;
  return jsonb_build_object('matched', to_jsonb(matched), 'frameworks', fw, 'serves', srv, 'gaps', gaps);
end $$;
comment on function knowledge.tree(text) is
  'The tree around a node, by slug or old id: path up and children down in every framework, serves links, and the gaps.';

-- ---------------------------------------------------------------------------
-- Row-level security and grants: a key reads; only the functions write.

alter table knowledge.domains enable row level security;
alter table knowledge.frameworks enable row level security;
alter table knowledge.levels enable row level security;
alter table knowledge.edge_kinds enable row level security;
alter table knowledge.slugs enable row level security;
alter table knowledge.guides enable row level security;
alter table knowledge.concepts enable row level security;
alter table knowledge.nodes enable row level security;
alter table knowledge.node_parents enable row level security;
alter table knowledge.edges enable row level security;
alter table knowledge.asks enable row level security;
alter table knowledge.v2_history enable row level security;

create policy v2_domains on knowledge.domains for select to knowledge_store using ((select knowledge.has_key()));
create policy v2_frameworks on knowledge.frameworks for select to knowledge_store using ((select knowledge.has_key()));
create policy v2_levels on knowledge.levels for select to knowledge_store using ((select knowledge.has_key()));
create policy v2_edge_kinds on knowledge.edge_kinds for select to knowledge_store using ((select knowledge.has_key()));
create policy v2_slugs on knowledge.slugs for select to knowledge_store
  using ((select knowledge.has_key()) and (domain <> 'legal' or (select knowledge.legal_access())));
create policy v2_guides on knowledge.guides for select to knowledge_store
  using ((select knowledge.has_key()) and (domain <> 'legal' or (select knowledge.legal_access())));
create policy v2_concepts on knowledge.concepts for select to knowledge_store
  using ((select knowledge.has_key()) and (domain <> 'legal' or (select knowledge.legal_access())));
create policy v2_nodes on knowledge.nodes for select to knowledge_store
  using ((select knowledge.has_key()) and (domain <> 'legal' or (select knowledge.legal_access())));
create policy v2_asks on knowledge.asks for select to knowledge_store
  using ((select knowledge.has_key()) and (domain <> 'legal' or (select knowledge.legal_access())));
create policy v2_node_parents on knowledge.node_parents for select to knowledge_store
  using (exists (select 1 from knowledge.slugs s where s.slug = node));
create policy v2_edges on knowledge.edges for select to knowledge_store
  using (exists (select 1 from knowledge.slugs s where s.slug = from_slug) and exists (select 1 from knowledge.slugs s where s.slug = to_slug));
create policy v2_history on knowledge.v2_history for select to knowledge_store
  using (exists (select 1 from knowledge.slugs s where s.slug = v2_history.slug));

revoke all on knowledge.domains, knowledge.frameworks, knowledge.levels, knowledge.edge_kinds, knowledge.slugs, knowledge.guides, knowledge.concepts,
  knowledge.nodes, knowledge.node_parents, knowledge.edges, knowledge.asks, knowledge.v2_history from public, anon, authenticated, service_role;
revoke all on function
  knowledge.legal_access(), knowledge._v2_writer(text, text), knowledge._v2_known(jsonb, text[]), knowledge._v2_arr(jsonb, text),
  knowledge._v2_slug(text, text, text, text), knowledge._v2_log(text, integer, jsonb, knowledge.agents, text),
  knowledge.put_guide(jsonb, text), knowledge.put_concept(jsonb, text), knowledge.put_ask(jsonb, text), knowledge.put_node(jsonb, text),
  knowledge.put_edge(text, text, text, text), knowledge.guide(text), knowledge.concept(text), knowledge.find_guides(text, text, text),
  knowledge.find_concepts(text, text), knowledge.tree(text)
  from public, anon, authenticated, service_role;

grant select on knowledge.domains, knowledge.frameworks, knowledge.levels, knowledge.edge_kinds, knowledge.slugs, knowledge.guides, knowledge.concepts,
  knowledge.nodes, knowledge.node_parents, knowledge.edges, knowledge.asks, knowledge.v2_history to knowledge_store;
grant execute on function
  knowledge.legal_access(),
  knowledge.put_guide(jsonb, text), knowledge.put_concept(jsonb, text), knowledge.put_ask(jsonb, text), knowledge.put_node(jsonb, text),
  knowledge.put_edge(text, text, text, text), knowledge.guide(text), knowledge.concept(text), knowledge.find_guides(text, text, text),
  knowledge.find_concepts(text, text), knowledge.tree(text)
  to knowledge_store;
