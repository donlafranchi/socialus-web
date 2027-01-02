-- bug #1676: every event log ran out of monthly partitions after November 2026, so writes
-- that log an event failed. Create partitions a year ahead; .github/workflows/event-partitions.yml
-- keeps them ahead from now on. Additive: create table if not exists only.
do $$
declare
  m date;
begin
  for i in 0..12 loop
    m := (date_trunc('month', now()) + make_interval(months => i))::date;
    perform public.ensure_member_events_partition(m);
    perform public.ensure_location_events_partition(m);
    perform public.ensure_group_events_partition(m);
    perform public.ensure_item_events_partition(m);
    perform public.ensure_place_events_partition(m);
  end loop;
end;
$$;
