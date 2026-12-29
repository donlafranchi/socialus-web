// The voice rules a script can hold, from the copy voice guide (the PM's voice
// and tone direction, approved 2026-10-06, and the brand voice in the design
// package). Plain, warm, a little playful, about 8th-grade reading.
//
// "error" flags fail the voice check when they are new. "check" flags are only
// shown in the copy inventory for the copywriter to look at: they need a
// person's judgment (a long sentence may be fine; "sellers" may be quoting
// someone). Rules a script can't hold (no forced rule of three, CTAs point
// outward) stay with the copywriter.

export interface Flag {
  rule: string
  level: 'error' | 'check'
}

interface Rule {
  rule: string
  level: Flag['level']
  test: RegExp
}

export const RULES: Rule[] = [
  { rule: 'em dash', level: 'error', test: /—/ },
  { rule: 'hustle word', level: 'error', test: /\b(grow(ing)? (your|the business)|growth|scal(e|es|ing) (up|your)|level(ed|ing)? up|crush(ing)? it|grind(ing)?|hustle|productivity|maximi[sz]e|optimi[sz]e|leverage)\b/i },
  { rule: 'put-on slang', level: 'error', test: /\b(dude|gnarly|stoked|bro|rad|epic|totally|y'?all|vibes?)\b|[\u{1F334}\u{1F3C4}\u{1F919}]/iu },
  { rule: 'promise', level: 'error', test: /\b(guarantee[sd]?|we promise|promise you|coming soon|soon you'?ll|will soon|someday|you'?ll love)\b/i },
  { rule: 'corporate transition', level: 'error', test: /\b(moreover|furthermore|additionally|essentially|in a world where)\b/i },
  { rule: '"corner"', level: 'error', test: /\bcorner of\b|\byour corner\b/i },
  { rule: '"near you" or "nearby"', level: 'error', test: /\bnear you\b|\bnearby\b/i },
  { rule: 'urgency', level: 'error', test: /\b(don'?t miss( out)?|act now|hurry|limited time|last chance|filling up fast)\b/i },
  { rule: 'people as a category', level: 'check', test: /\b(creators?|vendors?|sellers?|makers?|supporters?|patrons?|consumers?|users?)\b/i },
  { rule: '"not just X but Y"', level: 'check', test: /\bnot just\b[^.]*\bbut\b/i },
]

/** Rough syllable count: vowel groups, minus a silent final e. Good enough for a reading-level hint. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!w) return 0
  if (w.length <= 3) return 1
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g)
  return Math.max(1, groups?.length ?? 1)
}

/** Flesch-Kincaid grade level. */
export function gradeLevel(text: string): number {
  const words = text.split(/\s+/).filter((w) => /[a-z]/i.test(w))
  if (!words.length) return 0
  const sentences = Math.max(1, (text.match(/[.!?]+(\s|$)/g) ?? []).length)
  const syl = words.reduce((n, w) => n + syllables(w), 0)
  return 0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59
}

export const MAX_GRADE = 9
const MIN_WORDS_FOR_GRADE = 12

export function checkCopy(text: string): Flag[] {
  const flags: Flag[] = RULES.filter((r) => r.test.test(text)).map(({ rule, level }) => ({ rule, level }))
  const plain = text.replace(/\{[^}]*\}/g, 'it')
  if (plain.split(/\s+/).length >= MIN_WORDS_FOR_GRADE && gradeLevel(plain) > MAX_GRADE) {
    flags.push({ rule: `reads above grade ${MAX_GRADE}`, level: 'check' })
  }
  return flags
}
