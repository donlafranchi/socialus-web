# Working on the app's words

*As of 2026-12-11. For the copywriter, and for the agents who apply their edits. Moves into the knowledge store with the voice guide once that is approved.*

## 1. See every word

- **The list:** [`docs/copy-inventory.csv`](copy-inventory.csv). Open it on GitHub (it shows as a searchable table) or import it into Google Sheets.
- **One row per piece of text** a member can read: headings, buttons, hints, empty screens, errors, page titles.
- **Columns:** the screen it shows on, the exact words, any voice flags, the date it last changed, and where it lives in the code (for the agent, not for you).
- **What's new:** sort by *Last changed* to see what was written since your last pass.
- **Kept fresh by an agent:** it is rebuilt from the code before each review round and at least weekly, so it always matches the live app. Words built on the fly show their blanks in braces, like `Skipping {date}`.

## 2. Suggest changes

- **Make a copy** of the sheet and add two columns: **New words** and **Why** (optional).
- **Fill only the rows you want changed.** Leave the rest alone.
- **Hand it back** to Don (a link to the sheet is enough). If you have a GitHub account, you can instead open an issue titled `change · Copy: <screen>` and attach the sheet.
- **Not sure where a line shows?** Ask; the agent can send a screenshot.

## 3. How changes get reviewed

1. **An agent applies the sheet** in one change, row by row, and lists every before and after.
2. **The voice check runs on its own.** It stops new text with an em dash, hustle words, put-on slang, promises, urgency tricks, corporate filler, or "near you" / "nearby". It also marks long, hard sentences and people named as a category for a person to look at.
3. **Don approves the wording** (words are his call). He looks at the changed screens on socialus.org and asks for fixes forward.
4. **Plain only, no playfulness:** errors, safety, reports, sign-in and account screens. Terms and Privacy also go past counsel.

## 4. The voice, in short

- Plain, warm, a little playful. About 8th-grade reading. Short sentences, common words, talk to "you".
- A subtle California ease: unhurried, sunny not loud, one light touch per screen at most.
- No em dashes. No hustle words (grow your..., scale, level up, crush it, grind). No put-on slang (dude, stoked, gnarly). No promises about the future. No "don't miss out".
- People are never a category (no creators, vendors, sellers). Say "here" or name the town, never "near you".
- Point outward: meet up, show up, join in. Never stay, scroll, keep going.
- Never show someone a zero on their own work: "Nobody's in yet", not "0 RSVPs".

## For agents

- Rebuild the list: `npx tsx scripts/copy-inventory.ts` (needs full git history for the dates: `git fetch --unshallow` in a cloud checkout). Commit the CSV.
- The voice check is `scripts/copy-voice.test.ts`, in `npm test`. It fails only on flags not already in `scripts/copy-voice-baseline.json`. When you fix old copy, rerun `npx tsx scripts/copy-inventory.ts --baseline` so the known list shrinks. Accept a wrong flag only with a reason in the PR.
- A copy PR is labelled `human-review` with each before and after under `## Review`.
