-- #1612: search matches each word on its own, in any order, ranked by how
-- many words a record holds; with two or more words, one in the slug or name
-- ranks first. One word finds what it found before. 26 rows come back so the
-- tool can say that more exist past the 25 it shows.

create or replace function knowledge.find_guides(p_q text, p_domain text default null, p_kind text default null)
returns table (slug text, kind text, name text, text text, status text, holds text, domain text)
language sql stable set search_path = '' as $$
  with q as (select btrim(coalesce(p_q, '')) as whole,
                    array(select x from regexp_split_to_table(btrim(coalesce(p_q, '')), '\s+') x where x <> '') as words)
  select g.slug, g.kind, g.name, g.text, g.status, g.holds, g.domain
    from knowledge.guides g
   cross join q
   cross join lateral (
     select count(*) filter (where g.slug ilike '%' || x || '%' or g.name ilike '%' || x || '%' or g.text ilike '%' || x || '%'
                                or g.why ilike '%' || x || '%' or x = any (g.was)) as hits,
            count(*) filter (where g.slug ilike '%' || x || '%' or g.name ilike '%' || x || '%') as titled
       from unnest(q.words) x) m
   where (p_domain is null or g.domain = p_domain) and (p_kind is null or g.kind = p_kind)
     and (q.whole = '' or m.hits > 0 or q.whole = any (g.was))
   order by (g.status = 'retired'), m.hits desc, case when cardinality(q.words) > 1 then m.titled else 0 end desc, g.slug
   limit 26
$$;

create or replace function knowledge.find_concepts(p_q text, p_domain text default null)
returns table (slug text, name text, text text, status text, domain text, other_names text[])
language sql stable set search_path = '' as $$
  with q as (select btrim(coalesce(p_q, '')) as whole,
                    array(select x from regexp_split_to_table(btrim(coalesce(p_q, '')), '\s+') x where x <> '') as words)
  select c.slug, c.name, c.text, c.status, c.domain, c.other_names
    from knowledge.concepts c
   cross join q
   cross join lateral (
     select count(*) filter (where c.slug ilike '%' || x || '%' or c.name ilike '%' || x || '%' or c.text ilike '%' || x || '%' or x = any (c.was)
                                or exists (select 1 from unnest(c.other_names) o where o ilike '%' || x || '%')) as hits,
            count(*) filter (where c.slug ilike '%' || x || '%' or c.name ilike '%' || x || '%'
                                or exists (select 1 from unnest(c.other_names) o where o ilike '%' || x || '%')) as titled
       from unnest(q.words) x) m
   where (p_domain is null or c.domain = p_domain)
     and (q.whole = '' or m.hits > 0 or q.whole = any (c.was))
   order by m.hits desc, case when cardinality(q.words) > 1 then m.titled else 0 end desc, c.slug
   limit 26
$$;
