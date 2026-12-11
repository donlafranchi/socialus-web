# Knowledge store v2 seed (prepared 2026-11-29; nothing proposed, committed or imported)

**As of 2026-12-05** · Source: hand-written · Maintained by: hand (set by tend-docs from the last commit date; the owner confirms on next edit)

**Counts:** guides.json 71 (34 principle incl. 16 other live or proposed PH-*, 22 rule, 15 practice) · ontology.json 52 concepts (33 domain, 19 the model itself) · trees.json 53 nodes (waitlist 23, Know your Page owner 30) · asks.json 17 · coverage.tsv 255 DROP rows (73 covered, 182 uncovered). Rebuild and check: `python3 _build.py` (JSON parses, slugs and links resolve, parent one level up, text ≤140, each KEEP/MERGE id in exactly one `was`).

**Where the 45 KEEP-AS went:** 34 to guides.json (D-0437 and D-0451 became rules), 9 to ontology.json as noun concepts (concept.member, page-member, post, proposal, venue, market, market-ring, ask, page-owner). Concept KEEPs that stated a relation were folded into nouns: e.g. "page-post-event" is concept.post + concept.event. Merge targets PH-0013/20/21/22/33/34/36/37/38/39/40/44/47/48 and the 5 practice.* targets are in guides.json with merged ids in `was`. `philosophy.*` slugs became `principle.*`.

**Uncovered (182), by where the substance lives today** (D- prefix dropped; F = socialus-plan scenario):
- F078 073 074 076 077 078 081 359 442 444 445 446 · F081 091 093 097 098 362 363 366 381 387 424 · F072 050-055 057 058 · F056 003 004 006 007 009 010 · F082 102-105 107 108 · F074 061-063 422 423 · F118 181-183 185 186 · F136 395-397 403 456 · F080 084-087 379 459 · F087 113-116 · F102 156 157 367 383 · F125 192-194 198
- F061 026-028 · F063 031-033 · F089 117 121 447 · F095 133-135 · F100 149 151 449 · F059 013 015 · F071 045 046 · F085 110 111 · F092 128 394 · F117 177 450 · F128 202 351 · F129 354 370 · one each: F030 419, F058 011, F060 025, F064 035, F065 036, F068 043, F069 044, F079 082, F084 109, F086 112, F090 123, F091 126, F096 138, F099 146, F101 152, F107 166, F108 167, F109 169, F110 461, F111 462, F126 199, F131 371, F132 405, F134 375
- product docs: business-jurisdiction 222 283-288 · nouns 219 220 225 226 245 · design-language 337-341 · surfaces 343 344 346 347 349 · groups 301-303 391 · item 306 307 309 · location 313 315 429 · messaging-problem 203 · metrics 204 · model 205 · verbs 260 · contributions 290 · page-owner 291 · discovery 297 · moderation 327 · places 332 · page-kinds 455
- code/infra: Supabase advisor allowlist 282 · socialus-web INFRASTRUCTURE.md 431 · history only, nothing to act on: 056 060 153 230 251 268-270 273 293 453

**needs-pm-name (30):** waitlist: outcome.more-towns-open-with-active-members, opportunity.i-want-socialus-in-my-town (#1558: outcome and need wording go to the PM). Know your Page owner: outcome.more-members-support-a-local-page, opportunity.know-who-im-supporting, assumption-test.card-choice, strategic-theme.members-choose-local-pages (working name), feature.page-owner-card, feature.page-owner-clips, all 7 stories, story-map.back-someone-local, its 5 activities and 8 steps, release-slice.owner-card-and-clips (brief awaiting his A/B/C).

**Unsure:**
- Strategic theme "Opening a town" and epic "Sacramento opens" treated as approved because they were in the example he approved; JY-LAUNCH activity/step names treated as approved (from his 11-22 words), JY-LOCAL's not.
- `holds` follows the merge target: principle.joined-not-assigned, only-extraction-is-fixed, data-serves-members and practice.planning-views are for-now though a merged record held always (noted per record).
- practice.how-the-store-is-built (proposed) still says journey = epic; the PM's later #1558 comment says journeys are story maps. Followed the comment.
- `check` paths were matched by file name in socialus-web/socialus-plan, not read; rule.transactions-visible-to-parties and rule.visibility-is-union both point at the visibility matrix test.
- Tree `status` carries needs-pm-name per the brief, so build state moved to a separate `built` field (built / part-built / not-built; JY-LAUNCH activity build states are my reading).
- Epic was ["CO-0070","D-0412"] and solution.waitlist keeps CO-0002's "deferred" though its waitlist part is built. The "by December 4" date for the PM's walk came from the task, not a record.
- concept.tag touches open ASKs D-0047, D-0229, D-0443; concept.page vs D-0208/D-0454 (Items) and D-0231 (components) is open too. principle.find-and-discover may be overtaken by concept.ask (noted).

## Keeping the seed and live in step
The store is edited live with `put`; the seed must follow in the same day, or a loader re-run undoes the live change. `npx tsx scripts/knowledge/v2-diff.ts` (with `KNOWLEDGE_KEY`) lists every guide, concept and link where they differ and exits 1; tree nodes are not compared yet.

## Domains
Every record has a domain (PM-approved 2026-11-30, #1558): building, finance, telemetry-and-bugs, communications, trust-and-safety, legal. Design and marketing are new values, added when their first record arrives (guideline.one-store-many-areas).
