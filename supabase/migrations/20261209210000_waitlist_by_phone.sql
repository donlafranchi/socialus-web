-- #1662 — a person outside an open market can wait by phone alone (the PM, 2026-12-09: "ask people their zip code
-- first and then we can offer them to add their phone number for the signup waitlist if they're not near
-- Sacramento"). No account and no code: the number is checked with a code only at sign-up, when the market opens
-- (F081). A third identity for an anonymous row, beside a member and an email.
--
-- The same row keeps whether the person visits Sacramento often (the PM, 2026-12-10: "ask them if they visit
-- Sacramento often … ask the people directly and tailor to them"). Asked only on this path; null elsewhere.
--
-- Widens what a row may be (a phone with no member and no email); every existing row already satisfies the new
-- check. Reading stays as closed as it was: `phone` is already staff-only by grant (20261113140000).

alter table public.metro_waitlist drop constraint metro_waitlist_one_identity;

alter table public.metro_waitlist
  add constraint metro_waitlist_one_identity
  check (num_nonnulls(member_id, email) = 1 or (member_id is null and email is null and phone is not null));

-- One row per number among phone-only rows, across every market: a re-join is an update, a new zip moves the count
-- (F076.4, F076.5). An email row that also gave a phone is identified by its email, not here.
create unique index metro_waitlist_phone_unique
  on public.metro_waitlist (phone)
  where member_id is null and email is null;

comment on constraint metro_waitlist_one_identity on public.metro_waitlist is
  'Exactly one identity: a member, or an email, or (with neither) a phone. A row with two would be countable twice.';

alter table public.metro_waitlist add column visits_open_market boolean;

comment on column public.metro_waitlist.visits_open_market is
  'Phone-only rows: the person''s own answer to "Do you visit Sacramento often?" (the PM, 2026-12-10). Null when not asked.';
