import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BASELINE, baselineKey, collect, extract, screenFor } from './copy-inventory'
import { checkCopy, gradeLevel } from './copy-voice'

const errors = (t: string) => checkCopy(t).filter((f) => f.level === 'error').map((f) => f.rule)

describe('voice rules', () => {
  it('rejects copy that breaks the voice', () => {
    expect(errors('Nothing here yet — try wider')).toEqual(['em dash'])
    expect(errors('Grow your audience and level up')).toEqual(['hustle word'])
    expect(errors('Dude, this is gnarly')).toEqual(['put-on slang'])
    expect(errors('More towns coming soon')).toEqual(['promise'])
    expect(errors('Moreover, it helps')).toEqual(['corporate transition'])
    expect(errors('Find shops nearby')).toEqual(['"near you" or "nearby"'])
    expect(errors("Don't miss out! Filling up fast.")).toEqual(['urgency'])
  })

  it('lets plain, warm copy through', () => {
    for (const t of [
      "Here's what's on this weekend.",
      'That didn’t go through. Mind trying again?',
      'Nothing here yet. Maybe try a bit wider.',
      'Add a picture when you get a minute.',
      'Plenty going on. No rush.',
    ])
      expect(checkCopy(t)).toEqual([])
  })

  it('asks a person to look at long, hard sentences and at people named as a category', () => {
    expect(gradeLevel('See you out there.')).toBeLessThan(5)
    const hard = 'Organizational accountability necessitates comprehensive documentation of administrative responsibilities and institutional considerations throughout every participating organization nationwide.'
    expect(checkCopy(hard).map((f) => f.level)).toContain('check')
    expect(checkCopy('Sellers can add a photo').map((f) => f.rule)).toEqual(['people as a category'])
  })
})

describe('copy inventory', () => {
  it('finds the words a member reads and skips the code around them', () => {
    const src = `
      import x from 'some module here'
      export default function P() {
        const q = db.from('t').select('id, name, created_at')
        if (kind === 'a long kind') return null
        return <div className="flex gap-2 text-sm" aria-label="Your saved posts">
          Nothing saved yet.
          <input placeholder="Search for something" type="text" />
          {err && <p>{\`Couldn't save \${name}. Try again.\`}</p>}
        </div>
      }`
    const texts = extract(src, 'src/app/you/saved/page.tsx').map((e) => e.text)
    expect(texts).toEqual(['Your saved posts', 'Nothing saved yet.', 'Search for something', "Couldn't save {name}. Try again."])
  })

  it('names the screen in words', () => {
    expect(screenFor('src/app/(main)/you/saved/page.tsx')).toBe('Page /you/saved')
    expect(screenFor('src/app/join/actions.ts')).toBe('Page /join (actions)')
    expect(screenFor('src/components/explore/AreaPicker.tsx')).toBe('Shared piece: explore / AreaPicker')
  })
})

describe('voice check on the app', () => {
  it('adds no new voice errors beyond the known list', () => {
    const known = new Set<string>(existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : [])
    const fresh = collect().flatMap((e) =>
      e.flags.filter((f) => f.level === 'error' && !known.has(baselineKey(e, f.rule))).map((f) => `${e.file}:${e.line} ${f.rule}: ${e.text}`),
    )
    // Fix the words. If a flag is wrong for this string, say why in the PR and
    // run `npx tsx scripts/copy-inventory.ts --baseline` to accept it.
    expect(fresh).toEqual([])
  })
})
