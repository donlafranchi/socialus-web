<!-- The PM reads the top of the PR and nothing more. Keep ONE of the two openings
     (the store's practice.pr-review-call), then the sections below. The `door` check
     reads the Door, Cleanup and Friction lines; `issue-lint` reads Path and the Issue. -->

## The PM doesn't need to review.
<!-- One line saying why not, e.g. "Test-only; no behaviour changes." -->

## Review
<!-- Only for: Path: new territory · new or changed member-facing copy · a deviation
     from the scenario · a judgement-word criterion. Add the `human-review` label.
     Plain words for someone holding a phone: no paths, function names or ticket numbers. -->
**Open on socialus.org after merge:** <page> · 1. … 2. … 3. … · **You should see:** …

## Intent
<!-- What this PR does and why, in one or two plain sentences. -->

Door: two-way | one-way
<!-- Keep one. two-way: a revert puts it back; merge it yourself once every check is green.
     one-way: hard to undo (sign-in or security, secrets, money, a migration that drops, rewrites
     data, edits an applied migration or widens who sees existing data, deleting member data,
     links people have shared, the door check). Never merge it yourself: it waits for the PM's
     `pm-approved`, which stands until a later commit touches a one-way file, or for his own run
     of Apply migrations on the branch when the only one-way files are migrations. A migration
     that only adds is two-way. Paths in .github/one-way-paths.txt are one-way whatever this line
     says. A one-way change you can ship dark behind a flag (src/lib/flags) often becomes two-way. -->

Cleanup: none | done | #issue
<!-- Anything this PR leaves behind (a flag to remove, old code, a temporary path)? none,
     done in this PR, or the Issue that tracks it (title `chore · Cleanup: …`, with when it is ready). -->

Path: well-worn | new territory
<!-- Keep one, with 2–3 precedent links. issue-lint fails a PR without this line. -->

## System changes
<!-- What part of the system this touches and how: uses existing pieces as designed, changes
     how an existing piece behaves, or adds a new piece (table, service, outside tool, trust
     boundary). 3–5 bullets or a small diagram. "None beyond <area>" is fine for small PRs. -->

## Verification
Verified: live DB | local Postgres | unit tests only | not verified
<!-- What you ran and what it showed. Say what you could not verify. Unverified work opens as a draft. -->

Reviewed by: <a second session that did not write the code, posting its findings as a GitHub review; required for a UI PR (src/app, src/components), for anything touching src/actions or supabase/, and for CI and deploy files (.github/second-review-paths.txt; the door check reads this line). Rules: REVIEW.md. Otherwise "none: why".>

Friction: none | #issue
<!-- Before you mark this ready: what was hard, what was missing? Slow or flaky steps, repeated
     work, missing information, wrong docs. File each lasting one as a friction issue (search open
     `friction` issues first and comment on a match) and list them here, or write none. -->

Closes #
