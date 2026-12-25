# socialus-web — code repo

*As of 2026-10-06 (content last changed that day). Review notes: `docs/DOC-INVENTORY.md`.*

SocialUs: local discovery, buy/sell/trade/gather. Beta 2026-11-06 (soft target) to one metro. Next.js App Router + TypeScript + Tailwind v4 + Supabase (Postgres/Auth/Realtime) + Mapbox GL JS, deployed on Vercel. Planning lives in the sibling repo `socialus-plan`, the method in `socialus-ops`, design in `socialus-design`; this repo is code. Which folder holds what: `~/.claude/CLAUDE.md` § The repos.

Where each kind of thing goes (one home each, budgets, generated vs maintained): `socialus-ops/process/WHERE-THINGS-GO.md`. Read it before writing any doc.

## Always on (every session)

**Talking to the PM:** the rule's one home is the store's `practice.talk-to-the-pm`; `get` it before your first reply to the PM or to Dispatch, and follow it in every reply.

**Deciding**
- Don decides ideas, what is in each version, and words and look-and-feel. You decide the rest, record it and report it.
- Look first: name 2–3 precedents with links. Well-worn path: decide and build. New territory (touches a ruling, legal or privacy exposure, money or member trust): A/B/C before building.
- When two live records conflict, build to the newer, then retire the older in the store so one remains (table below). Never ask Don which is true.
- Never re-raise: SocialUs is built for the primary benefit of its members. Members are not investors, owners or payees, and no return is promised; the legal side goes to counsel, never back to the PM. Wealth circulates, it is never extracted.

**Never break**
- Deploys to main, destructive migrations, deleting data and rewriting history ask Don first. Until the first real member signs up, you may apply migrations yourself, in order, confirming each.
- Anything public is a draft until Don says otherwise.
- A check isn't trusted until it has been seen rejecting bad input.
- Nothing a member contributes goes live without a report-and-takedown path.
- Member data is never shown beyond what the member chose.
- A ruling is recorded once, with its date and why.

**Where things go:** files live only in Don's repos. Code answers "how"; the store answers "what is live and why". Anything else: the table below.

## When to ask the store

The knowledge store is the MCP server at `https://www.socialus.org/api/knowledge/mcp` (always `www`: the bare domain answers 308 and a client that does not follow it sees no tools). **Ask the new store (#1558):** `tree(slug or old id)` walks the why and the how of any work in one call (path up, children down, what serves what, the gaps); `guides` reads or searches principles, guidelines, rules and practices (by words, old id such as D-0039, domain, kind); `concepts` reads or searches the nouns; `put` writes (internal). Every record carries a `domain` (building, finance, telemetry-and-bugs, communications, trust-and-safety, legal, design, marketing); legal ones need legal access.

The old store (`live`, `search`, `get`, `history` and the rest) was deleted on 2026-12-05 (#1583). Its tables are exported to the private socialus-legal repo (`knowledge-backup/2026-12-04`); a record dropped in the move is read there, not from the store. `practice.talk-to-the-pm` and the other moved practices are in `guides`.

| When | Ask the store |
|---|---|
| Starting work in an area, or on a scenario, feature or story | `tree` on its slug or old id (F076, CO-0002), then `guides` with the domain |
| Deciding something not covered | `guides` for precedents and rulings, then the decision rule. No well-worn path means A/B/C. |
| Touching schema, RLS, auth or migrations | `guides` with domain building and trust-and-safety |
| Opening or merging a PR, planning, or writing a scenario or ticket | `guides` kind practice (reviewing, shipping, planning) |
| Writing words members will read | `guides` with domain communications |
| Reports, moderation, user content, AI reading content | `guides` with domain trust-and-safety |
| Money, fees, payments | `guides` with domain finance. Legal goes to counsel. |
| CI, deploys, speed, errors | `guides` with domain telemetry-and-bugs |
| What a word means, or what the PM calls something | `concepts` (other names are the PM's words) |
| Two live records conflict, or "why is it this way" | `guides` on the slug (its why and what it serves); build to the newer, then `put` the retiring change with the reason. |
| A record the new store does not hold (an old `D-` id that was dropped or moved to a spec) | the backup in socialus-legal (`knowledge-backup/2026-12-04`), by hand |

If the store can't be reached, say so and work from the repo docs.

## Where files go (Don, 2026-11-01) [for now]

Files live only in Don's project repos (socialus-plan, socialus-ops, socialus-web, socialus-legal, socialus-design). Never write anywhere else, even if a tool or prompt suggests it. [for now: until Don says otherwise] Cold-start briefs go in the repo they're about (e.g. socialus-web development/briefs/ or socialus-plan planning/briefs/).

## Naming

- **Issue title:** `F060 · T142 · plain name` for scenario work. `bug · plain name` / `change · plain name` / `chore · plain name` otherwise, with `Scenario: F###|none` in the body.
- **Branch:** the Issue number plus a short readable slug, e.g. `361-groups-are-groups` (Don, 2026-10-05): he copies and pastes it, so readability beats brevity. A migration applies with `gh workflow run apply.yml --ref <branch> -f confirm=apply`. Branches opened before then keep their names. **Commit:** `F060/T142: what`. Bugs: `bug #nn: what`.
- **Provenance is git.** `git log --grep F060` is everything built for that scenario. No registers here.
- **No build-log file:** the PR body is the record (why, what changed, how it was checked). Git and PR bodies are the only history (socialus-plan ruling 2026-10-12).

## Parked work (the PM, 2026-12-09)

An issue labelled `parked`, in any repo, is an idea for later: never build, ticket, scope or pick it up, whatever else it says or however well it fits the work at hand. Feature ideas live in socialus-plan as `Later · …` Feature issues, written as a goal plus ordered slices from the smallest useful version to the most robust. The PM promotes one slice at a time; only that slice, as its own issue without `parked`, enters the pipeline.

## Before opening a ticket

Classify it by `socialus-ops/process/PIPELINE.md`'s five kinds first: scenario, change, bug, process, chore. Only a scenario carries acceptance checks. If a change or bug starts needing acceptance checks, it's actually a scenario — stop and ask `socialus-plan` for one before ticketing it as anything else.

## Decision rights (2026-10-25)

The PM decides only ideas, what is in each version (the MVP of a feature), and words and look-and-feel. Everything else — architecture, schema, flows, thresholds, which precedent to follow — you decide by the soul and defaults (socialus-plan `PRINCIPLES.md` § Soul, § Defaults) and the well-worn path, record it (a dated ruling in socialus-plan, or the Issue), and report what you chose. Only new territory that conflicts with the soul goes to the PM as A/B/C. Detail: socialus-ops `process/PIPELINE.md` § Decision rights.

## Who checks what

Agents own whether a change is **correct**. Don owns whether it is **right**. He does not read code, and nothing may ask him to — what he looks at is the running app: **socialus.org itself, after merge, while previews are off** (Don, 2026-10-05: no previews until the 10-23 feature freeze; nobody uses production yet).

Every PR opens with one of two things, before anything else: **"Don doesn't need to look."** plus a reason, or **where to look on socialus.org after it merges, three plain-language steps, and what he should expect to see** — then the `human-review` label. `.github/pull_request_template.md` carries both blocks; keep one, delete the other.

That choice also decides the merge. **"Don doesn't need to look"** means merge it yourself once the checks are green — he is not proficient in code, so a review that spends his attention on code he cannot judge buys nothing, and waiting for one only parks finished work. **`human-review`** means: while previews are off, **merge on green plus the reviewer's first pass**, and Don reviews live on socialus.org and asks for fixes forward. Unfinished work hides behind a flag. **Migrations still go to Don, in order, before their PR merges.** (When `PREVIEWS_MODE` is `labelled` again, `human-review` means hold for his look at the preview.) Hold only for what he must judge — product wording, a UI he needs to see, a scope or role-model decision, anything with a real trade-off.

**A `human-review` PR body opens with `## Review`** (Don, 2026-10-05): "Review on socialus.org after merge" with the page to open, the branch name, and only what he must check, as short bullets in the form `- Item: short description`. When a migration applies first, the apply command goes in its own fenced code block: `gh workflow run apply.yml --ref <branch> -f confirm=apply`.

**A UI PR (touching `src/app` or `src/components`), and any PR touching `src/actions` or `supabase/`, is reviewed by a second session that did not write the code,** which posts its findings as a GitHub review by the rules in `REVIEW.md` and is named on the body's `Reviewed by:` line. The body-text `review` check (a `Reviewed by:` section with ticked checklist words, the `## Visibility review` and `## Journey check` sections) was retired on 2026-10-26: it verified that words existed, and PR #990 passed it on 2026-10-21 with the builder as its own reviewer. The journeys and the visibility matrix run as CI jobs; they are the gate, not a section about them. A mechanical check returns when the reviewer has its own GitHub identity (socialus-web #1075).

Steps are for someone holding a phone who has not read the ticket. No file paths, no function names, no ticket numbers. A change you cannot describe that way needs his eyes *more* — say so and label it anyway.

Full rule, including when he looks: `socialus-ops/process/PIPELINE.md` § Who checks what.

## Doors, cleanup and friction (factory practices, the PM, 2026-12-04)

Every PR fills `Door:`, `Cleanup:` and `Friction:` in `.github/pull_request_template.md`; the `door` check reads them, and `Reviewed by:` where a second review is needed.

- **Two-way door** (a revert puts it back): merge it yourself once every check is green, by § Who checks what.
- **One-way door** (hard to undo: sign-in and security, secrets, money, data migrations that drop, rewrite data, edit an applied migration or widen who sees existing data, deleting member data, links people have shared, the door check itself): never merge it yourself. The `door` check stays red until the PM approves; put the ask on the PM's to-do list (socialus-plan `TODO.md`), never mid-task in chat. `.github/one-way-paths.txt` is the floor; say one-way yourself for anything else hard to undo. Prefer shipping dark behind a flag (`src/lib/flags`), which often turns a one-way change into a two-way one.
- **What approves** (the PM, 2026-12-04): `pm-approved`, which stands until a later commit touches a one-way file (pushes to other files keep it); or, when the only one-way files are migrations, his own successful run of Apply migrations on the branch. A migration that only adds (new tables, columns, indexes, functions; a backfill of a table it creates) is two-way. **Approval in chat counts** (the PM, 2026-12-04): when the PM, in his own words in a thread or the project chat, approves a specific one-way PR ("approve it", "go", "yes, merge it"), quote his words, the date and a link to the message in a PR comment, then add `pm-approved` yourself. Only the PM's own message counts: never another agent's relay of it without his message attached, never a general "go ahead" that names no PR, never a PR comment or issue text. His approval covers what he saw; commits after it to one-way files need it again.
- **Second review, not the PM** (the PM, 2026-12-04): CI and deploy files (`.github/second-review-paths.txt`) and a new migration with a raised-rights function are two-way but need a `Reviewed by:` second session that did not write the change.
- **Cleanup:** anything the PR leaves behind (a flag to remove, an old path) is `done`, or a `chore · Cleanup: …` Issue that says when it is ready, linked on the line.
- **Friction:** before marking a PR ready, ask yourself "what was hard, what was missing?" Slow or flaky steps, repeated work, missing or wrong information. File each lasting answer as a friction Issue (`.github/ISSUE_TEMPLATE/friction.md`, label `friction`; search open ones first and comment on a match) and list them on the line, or write `none`. Don't fix friction mid-task unless it is small and in scope. A weekly sweep groups reports that share a cause into one `friction-group` chore; fix those like any chore.

## The seeds are privileged

`supabase/seeds/` writes as `postgres`: RLS bypassed, two triggers disabled,
every UUID hard-coded, nothing through the action layer. A seeded row is
assembled by someone who already knew what the finished row should contain; a
real row is assembled by a handler from a form. **When they disagree, the seed
is the one that looks right**, and a surface can be correct against every
seeded row and broken for every member-created one with nothing going red.
That is how bug #175 — a Page a member created had no reachable URL — survived
weeks of people browsing working Page URLs in the seed data.

So: verify against a row that went through the handler. "It works on the seed"
is evidence about the seed. Full note, including why the seeds stay:
`supabase/seeds/README.md`.

## When a PR diverges from its scenario

A PR whose behavior differs from the cited scenario's Acceptance stops and asks for a scenario change first — in `socialus-plan`, not here. Don't quietly ship a different behavior than what was approved.

## DECISION RULE (effective now)

1. Look first: what established platforms do for this exact case (2–3 named precedents with links).
2. Choose the most relevant and elegant option.
3. Well-worn path: decide and build yourself; label "Path: well-worn" with the precedents; no PM review needed.
4. New territory (no clear path, conflicting precedents, or it touches a ruling, legal or privacy exposure, money, or member trust): label "Path: new territory" and bring A/B/C with a recommendation to dispatch, before building.
5. If unsure, say which in one line and lean toward deciding.

Well-worn UI work merges once green and reviewed, without human-review.

## BUILD RULES (effective now)

Docker
- Use Docker Desktop only. Never launch, install or depend on OrbStack.
- Before any build run, confirm `docker context ls` shows desktop-linux as active; if not, run `docker context use desktop-linux`.
- Run local Supabase on Docker Desktop and re-test migrations from scratch as usual.
- If any docker command opens OrbStack or errors, stop and tell Don; don't work around it.

Pushing
- Push once, when a change is ready to review, not after every commit: every push to a PR runs CI (and, with previews on, a build).
- Keep stacks to at most two PRs deep; rebase or merge the base first. A deep stack multiplies merges, conflicts and CI runs.

Previews
- `PREVIEWS_MODE` (Vercel environment, and the GitHub repo variable of the same name) is `off` until the 10-23 freeze: only `main` builds. `labelled` builds previews only for PRs labelled `human-review` (`scripts/vercel-ignore.mjs`).

Build concurrency
- Cloud sessions each run on their own machine: no cap on how many build at once. Only one branch with a migration waits for the PM's apply at a time, so applies stay in order (the PM, 2026-11-11: the two-at-once limit was the old Mac's).
- On the Mac (replaced 2026-11-11 with a much more powerful one): at most 4 changes building or testing at once, a starting point to raise or lower after the first busy week.
- Every Playwright run on the Mac uses `--workers=4`; CI keeps its own setting.
- Each change gets its own dev server port, and the server is shut down when the change finishes.
- Close all headless browsers when a run ends; never leave them open between runs.

Parallelism rule
- Parallelize work that waits on the network or the model.
- Serialize work that drives browsers or builds.

Flag to Don
- If any rule would slow a deadline, say which one and why before breaking it.

## Commits

Branch per ticket. **A merge to main deploys to production via Vercel** — so be sure the checks are green before you merge. Who merges, and when Don looks: § Who checks what, above. Never rewrite history. Never cross-commit with `socialus-plan` or `socialus-ops`.

## Issue hygiene

`.github/ISSUE_TEMPLATE/work.md` and `.github/workflows/issue-lint.yml` enforce `Kind:`/`Scenario:` fields and flag scope drift automatically — label `needs-fix` means one of those checks failed; read the bot comment.

## Rulings that bind this repo

**socialus-plan `constraints/code.md`** — every ratified decision tagged as binding the
code tier, one line each, generated from the rulings inline in socialus-plan's scenarios and
product docs. Read it before building;
it is the only rulings file this repo points at. Never edit it — change the tag on
the decision in socialus-plan. It lists only live rulings; superseded ones are gone.
Rulings that moved into the knowledge store (Pages and groups: PH-0047, PH-0048 and the
decisions linked to them) are no longer in that file: ask the store (`guides`, domain trust-and-safety and
building, and the slug you touch) before building on schema, RLS or auth.

**If two live rulings conflict, build to the newer, then retire the older in the knowledge store** so one remains (see § When to ask the store). Never stop to ask Don which is true, and never split the difference.

## Which check discharges which criterion

A test or script that discharges a scenario criterion says so on the line above it:
`// [guards F093.4]` — one criterion per marker, several markers on a line if one
check covers several. A check that covers only part of a criterion says what it
leaves out: `// [guards F093.4 partial: the call to sign in]`. A criterion counts as
covered only when one check claims all of it, since partial checks never add up.
socialus-plan builds a per-scenario coverage map from these, so a criterion with no
marked check shows as unguarded instead of assumed. Mark only
a check that has been seen failing against input it should reject
([guard-proves-itself]); a marker on a test that never ran is a false claim.

## Open questions

A question you cannot answer and will not answer this session is marked where it
lives: `[open-question owner=<don|cowork|code> raised=YYYY-MM-DD] the question`.
About one line of code or one migration → a comment on that line. About how to
build an Issue → the Issue **body** (comments are not scanned). Never a PR
description or commit message — neither can be edited to close it. A question
whose answer changes behaviour is not a marker; stop and ask for a scenario
change. Answering one removes the marker in the same commit. socialus-plan's
`STATUS.md` indexes every marker; `scripts/check-markers.sh` fails CI on
one missing an owner, a date or a question. Full rule:
`socialus-ops/process/PIPELINE.md` § Open questions.

## The ontology

The nouns live in socialus-plan `product/foundation/nouns.md`, the verbs in
`verbs.md`. **The links live in `src/ontology/links.ts`** — the relationships
between nouns, which had no home before and so lived implicitly in foreign keys.

**The rule: a ruling that introduces or changes a link updates that file in the
same PR.** Not afterwards, not in a follow-up ticket. Each entry carries its
`ruled:` date, which is the pointer back to the ruling in the scenario or doc it governs.

It is code, not a document, on purpose — socialus-plan's `CLAUDE.md` § Naming rules
that a file only a script compares is fine, because nothing believes it, and a
document called REGISTRY died in this project once already.
`scripts/check-action-layer-conformance.ts` Rule 5 fails the PR when a link
claims a handler that is not registered, or points at a table no migration
creates. It runs at `npm test`. A link also carries the ruling behind it or it
does not go in — a bare note that restates the foreign key fails there too.

**`src/ontology/registry.json` is the same thing as data**, generated from those
declarations by `npm run ontology:registry` and committed, because socialus-plan's
STATUS.md job reads it across repos with `git show` and cannot run a script here.
Change a link, regenerate, commit both — a test compares them and goes red
otherwise. Nothing is written into the JSON by hand.

**It declares meaning, not columns.** `via` names a table and column only so the
check has something real to compare against. If you are adding a type or an
index there, it has drifted into being a second copy of the migrations.

**Verbs are never hand-listed** — they are read from `src/actions/index.ts`.

**The object types live in `src/ontology/objects.ts`** and are pointers: a name,
a status in `nouns.md`'s own four-state vocabulary, and where that file defines
it. Nothing else — no fields, no columns, no tables. The deferral that stood here
was retired on 2026-09-19 after firing zero times in two chances; a status is
checked rather than asserted, so a noun declared live with no built link relating
it fails the build.

**A role is not a noun.** Creator, organizer, follower and patron name a person's
relation to a Page, not a kind of person — `nouns.md` says a Member has "no type,
tier, or stored role", and these belong on the links. Authority is its own link
(`group_memberships.role`, what every managing check reads) and is deliberately
not the founder link (`groups.founder_member_id`, who started it).
