# Knowledge store v2: leftovers by topic

Written 2026-12-04. Everything the review settled went into the new store. What is below still needs a home or a decision, grouped by topic. Nothing here blocks the new store.

## Open decisions
- **Plan 8, our own tools:** honesty rule (D-0354, 0370) as a guideline; security records (D-0192, 0194, 0198) go to the pending practice how-the-store-is-built (needs the operator key); tool settings (D-0199, 0202, 0351, 0371, 0405) stay in their specs. Not yet decided.
- **Test the rules against failure cases:** robustness and gaps for Plan 8. The store's own SQL suite (supabase/tests/knowledge_store.sql) already covers the wall between departments; the rest is open.
- **Housekeeping drops:** about 7 records, history only.
- **Pending practices:** PR-0011 how-the-store-is-built and record-only-what-agents-reuse need the PM's operator key.

## Design (domain: design)
- Run the design-direction exercise: PM states the feeling and references, agents return 3 directions as real screens, PM picks. Then a full brand and design system (design system plus brand guidelines).
- Five provisional guidelines are in the store: widgets not screens, within reach of one hand, talk or type, honest and encouraging, look from what we have. Terracotta and Aime are the current direction.
- Check with real members that younger members prefer voice.
- Choose the generated-interface approach at build time (own components via the tool-call pattern is the fit; A2UI and MCP Apps are for other hosts).

## Marketing (domain: marketing)
- Not started. Same pattern: PM decides goal, audience, one message, go or no-go; agents bring options. A campaign is a tree under the outcome 'Sacramento opens'. D-0270 (name line and subhead locked) belongs here.

## Build tickets
- #1560 Items: things as nodes, Offer, Ask and Propose as verbs; add Project; free applies to products too.
- #1561 security views, #1562 child-photo block, #1563 rules agreement once per owner.
- Update the F082 spec for the rules-agreement change.
- Add checks for guidelines that have none.
- Remove the Rulings section from planning-trees.md.

## Later (parked until members ask)
- D-0061: weekly repeats. Posts plan: waits until members ask
- D-0082: moderation spec (F078). Later in the moderation plan (moderation plan, the PM, 2026-12-01)
- D-0133: neighbourhood search. Typed neighbourhood search waits until members ask; maps plan (the PM, 2026-12-01)
- D-0134: neighbourhood search. Providers naming neighbourhoods and vouching wait until members ask; maps plan
- D-0167: kind pause before harsh words. Posts plan: waits until members ask
- D-0391: photo means an owner posted it. Posts plan: waits until members ask

## Records that move to their own specs or code

### Code and infrastructure
- **code: advisor allowlist in tests:** D-0282
- **code: copy module (F084):** D-0109
- **code: get-member-follows.ts (F065):** D-0036
- **code: owner panel breakpoints (F059):** D-0015
- **socialus-web INFRASTRUCTURE.md:** D-0431

### Copy and voice
- **copy tone guide (voice guide):** D-0270

### Design
- **design language doc:** D-0341

### Feature specs (socialus-plan scenarios)
- **Event item spec (was F072 posts):** D-0052
- **F056 Pages contact settings spec:** D-0003
- **F061 Create flow spec:** D-0026, D-0027
- **F074 recurrence spec:** D-0062
- **F078 reporting spec; guideline.moderation-grows-with-the-community governs:** D-0076
- **F080 composer copy:** D-0459
- **F080 spec / code: hash check and screening; drop the no-children confirmation:** D-0379
- **F081 footer spec:** D-0091
- **F082 spec; code change web #1563:** D-0105
- **F086 /you spec:** D-0112
- **F090 links spec:** D-0123
- **F091 copy:** D-0126
- **F100 AI moderation spec; guideline.moderation-grows-with-the-community governs:** D-0151
- **F102 moderation spec (parked options):** D-0156
- **F102 safety spec:** D-0367, D-0383
- **F110 Issue:** D-0461
- **F111 Issue:** D-0462
- **F125 knowledge store spec:** D-0192
- **F125 spec / store infra code:** D-0194, D-0198
- **F126 spec:** D-0199
- **F128 spec:** D-0202, D-0351
- **F129 spec:** D-0354, D-0370
- **F131 spec:** D-0371
- **F132 spec:** D-0405
- **Page posts section spec (F072):** D-0050
- **Pages and places spec; concept.place holds the rule:** D-0313
- **contributions spec (ideas) / outcome.local-money-comes-back:** D-0290
- **market intelligence spec (search demand); unknown words get their own record:** D-0121
- **moderation spec (F078):** D-0073, D-0074, D-0077, D-0359, D-0442, D-0445
- **notifications spec; spirit in guideline.no-pull-back:** D-0260
- **samples / unclaimed Pages spec:** D-0349
- **search / market intelligence spec:** D-0117, D-0397, D-0403, D-0447
- **search spec; concept.tag governs:** D-0045, D-0394
- **shop / Page spec: sellers without a fixed location say where they will be next; Event item location:** D-0058
- **shop / Page spec: vendors without a fixed location (e.g. farmers-market sellers) say where they will be next:** D-0010
- **surfaces spec / roadmap:** D-0344
- **unclaimed Page claim spec (systems/groups.md):** D-0301
- **unclaimed Pages / seeding spec (systems/groups.md):** D-0302
- **waitlist / open-your-town spec (solution.waitlist):** D-0185, D-0186
- **waitlist spec (solution.waitlist):** D-0182
- **waitlist spec (solution.waitlist); concept.waitlist holds the rule:** D-0181, D-0343

### Product docs and other
- **Issue ranks / roadmap:** D-0456
- **foundation/metrics.md:** D-0204
- **socialus-legal launch plan; practice.park-what-needs-an-expert:** D-0093
- **socialus-ops build rules:** D-0063
