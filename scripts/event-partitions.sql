-- bug #1676 Run weekly by .github/workflows/event-partitions.yml: rotate, then fail if any
-- event log has no partition for next month.
select public.rotate_member_events_partitions();
select public.rotate_location_events_partitions();
select public.rotate_group_events_partitions();
select public.rotate_item_events_partitions();
select public.rotate_place_events_partitions();

do $$
declare
  t text;
  next_month text := to_char(date_trunc('month', now()) + interval '1 month', '"y"YYYY"m"MM');
begin
  foreach t in array array['member_events','location_events','group_events','item_events','place_events'] loop
    if to_regclass(format('public.%s_%s', t, next_month)) is null then
      raise exception '% has no partition for next month (%)', t, next_month;
    end if;
  end loop;
end;
$$;

select p.relname as log, max(c.relname) as latest_partition
  from pg_inherits i
  join pg_class c on c.oid = i.inhrelid
  join pg_class p on p.oid = i.inhparent
 where p.relname in ('member_events','location_events','group_events','item_events','place_events')
 group by p.relname order by 1;
