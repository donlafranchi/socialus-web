// #1666 The chat's read of the town: Explore's own loadBrowse with its search box, Category, Date and Type filters.
// Server only. The member's own town first; a member with none falls back to the town this device last browsed.
import { cookies } from 'next/headers'
import { METRO_COOKIE } from '@/lib/browse/remembered-metro'
import { loadBrowse, readSessionSeed } from '@/app/explore/load'
import { DEFAULT_BROWSE_FILTERS, type BrowseFilters } from '@/lib/browse/filters'
import { normalizeTag } from '@/lib/groups/tags'
import type { ChatSearch } from '@/lib/chat-agent/agent'
import { tomorrowIn, type TruthQuery } from '@/lib/chat-agent/eval'

export async function exploreReader() {
  const seed = await readSessionSeed()
  const remembered = (await cookies()).get(METRO_COOKIE)?.value || null
  return async ({ words, category, when, kind, postKinds = kind ? [kind] : [] }: TruthQuery) => {
    const filters: BrowseFilters = {
      ...DEFAULT_BROWSE_FILTERS,
      ...(postKinds.length ? { type: 'posts' as const, postKinds } : {}),
      tags: category ? [normalizeTag(category)] : [],
      // Explore's Date filter has no Tomorrow; it takes a picked day, which tomorrow is.
      date: when === 'tomorrow' ? tomorrowIn() : when,
    }
    const read = (slug: string | null) => loadBrowse(slug, null, { withMap: false, seed, search: words, filters })
    let snap = await read(null)
    if (!snap.metro && remembered) snap = await read(remembered)
    return { town: snap.metro?.name ?? null, slug: snap.metro?.slug ?? null, results: snap.results }
  }
}

export async function chatSearch(): Promise<ChatSearch> {
  const read = await exploreReader()
  return async (query) => {
    const out = await read(query)
    console.info('[chat] search', JSON.stringify({ ...query, town: out.slug, found: out.results.length }))
    return out
  }
}
