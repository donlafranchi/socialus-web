import { describe, it, expect } from 'vitest'
import { V2_TOOLS, treeText } from '@/lib/knowledge/v2'
import { TOOLS, runTool } from '@/lib/knowledge/tools'

const sample = {
  matched: ['feature.f'],
  frameworks: {
    delivery: [
      { slug: 'epic.e', level: 'epic', name: 'E', parent: null, status: 'ruled', built: null, matched: false },
      { slug: 'feature.f', level: 'feature', name: 'F', parent: 'epic.e', status: 'built', built: 'built', matched: true },
      { slug: 'story.s', level: 'story', name: 'S', parent: 'feature.f', status: 'built', built: 'built', matched: false },
    ],
    'opportunity-tree': [
      { slug: 'solution.s', level: 'solution', name: 'S', parent: null, status: 'idea', built: null, matched: false },
    ],
  },
  serves: [{ from: 'feature.f', to: 'solution.s' }],
  gaps: [{ slug: 'feature.f', gap: 'why' }],
}

describe('the v2 tools', () => {
  it('are in the tool list, and name no model', () => {
    const names = V2_TOOLS.map((t) => t.name).sort()
    expect(names).toEqual(['concepts', 'guides', 'put', 'tree'])
    for (const n of names) expect(TOOLS.map((t) => t.name)).toContain(n)
    for (const t of V2_TOOLS) expect(t.description).not.toMatch(/\b(claude|anthropic|openai|gpt|gemini|llama|haiku|sonnet|opus)\b/i)
  })

  it('tree text shows each framework indented by parent, the serves links, and the gaps', () => {
    const t = treeText('F076', sample)
    expect(t).toContain('delivery')
    expect(t).toMatch(/epic\.e[^\n]*\n\s+feature\.f[^\n]*\*[^\n]*\n {6}story\.s/)
    expect(t).toContain('opportunity-tree')
    expect(t).toContain('feature.f serves solution.s')
    expect(t).toContain('feature.f: no why')
  })

  it('are the only tools: the old store\'s verbs are gone', () => {
    expect(TOOLS.map((t) => t.name).sort()).toEqual(['concepts', 'guides', 'put', 'tree'])
    for (const n of ['live', 'search', 'get', 'history', 'propose', 'decide', 'retire', 'drop_idea']) expect(TOOLS.map((t) => t.name), n).not.toContain(n)
  })

  it('search shows 25 and says when more exist', async () => {
    const row = (i: number) => ({ slug: `guideline.g${i}`, kind: 'guideline', status: 'live', holds: 'always', domain: 'building', text: 't', other_names: [] })
    const db = (n: number) => ({ query: async () => ({ rows: Array.from({ length: n }, (_, i) => row(i)) }) }) as never
    for (const tool of ['guides', 'concepts']) {
      const many = (await runTool(db(26), tool, { query: 'a b' })).text
      expect(many.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(25)
      expect(many).toMatch(/More match than these 25/)
      expect((await runTool(db(25), tool, { query: 'a b' })).text).not.toMatch(/More match/)
    }
  })

  it('refuses a put with an unknown type, in words', async () => {
    const out = await runTool({ query: async () => ({ rows: [] }) } as never, 'put', { type: 'banana', record: {}, reason: 'x' })
    expect(out.isError).toBe(true)
  })
})
