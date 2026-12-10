-- #1666 Takes down the chat agent's test posts (the PM, 2026-12-10: "We can remove them with a sql script when
-- necessary"). The same as the post's own delete: it stamps dissolved_at, so every surface drops them.
-- Targets only posts on builder Pages whose headline starts "Sample · " (scripts/chat-test-posts.ts makes them).
-- Run in the Supabase SQL editor, or: supabase db query --linked -f scripts/chat-test-posts-remove.sql
update public.page_posts p
   set dissolved_at = now()
  from public.groups g
  join public.builders b on b.member_id = g.founder_member_id
 where p.group_id = g.id
   and p.headline like 'Sample · %'
   and p.dissolved_at is null
returning p.headline;
