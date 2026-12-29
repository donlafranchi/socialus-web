'use client'

// #1666 The chat window: the conversation, then a box to type in. Each answer carries at most one widget,
// reusing Explore's cards and map so a result looks the same wherever it shows.
import { useRef, useState, useTransition, type FormEvent } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { CardGrid } from '@/components/cards/CardGrid'
import { BrowseResultCard } from '@/components/browse/BrowseResultCard'
import { Button } from '@/components/ui/Button'
import type { AgentReply, ChatTurn } from '@/lib/chat-agent/agent'
import { chatAgentAction } from '@/app/explore/chat/actions'

const BrowseMap = dynamic(() => import('@/components/browse/BrowseMap').then((m) => m.BrowseMap), { ssr: false })

type Entry = { role: 'user'; text: string } | { role: 'assistant'; text: string; widget: AgentReply['widget'] } | { role: 'error'; text: string }

export function ChatAgent({ model }: { model: string }) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [draft, setDraft] = useState('')
  const [pending, start] = useTransition()
  const input = useRef<HTMLInputElement>(null)

  function send(e: FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || pending) return
    const next: Entry[] = [...entries, { role: 'user', text }]
    setEntries(next)
    setDraft('')
    start(async () => {
      const turns: ChatTurn[] = next.flatMap((x) => (x.role === 'error' ? [] : [{ role: x.role, text: x.text }]))
      const res = await chatAgentAction(turns)
      setEntries((now) => [...now, res.ok ? { role: 'assistant', text: res.reply.text, widget: res.reply.widget } : { role: 'error', text: res.error }])
      input.current?.focus()
    })
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6" data-testid="chat-agent">
      <div className="flex items-center justify-between gap-3">
        <p className="m-0 text-micro text-muted">Test chat for builders · {model}</p>
        <Link href="/explore/chat/eval" className="inline-flex min-h-11 items-center px-2 text-micro font-semibold">
          Run tests
        </Link>
      </div>
      {entries.length === 0 && <p className="text-muted">Ask for what you&apos;re after, like a pottery class or live music tonight.</p>}
      <ol className="m-0 flex list-none flex-col gap-4 p-0" aria-live="polite">
        {entries.map((x, i) => (
          <li key={i} data-role={x.role} className={x.role === 'user' ? 'self-end max-w-[85%] rounded-md bg-surface-2 px-3 py-2' : 'flex flex-col gap-3'}>
            <p className={`m-0 whitespace-pre-wrap ${x.role === 'error' ? 'text-danger' : ''}`}>{x.text}</p>
            {x.role === 'assistant' && x.widget?.kind === 'cards' && (
              <CardGrid data-testid="chat-widget-cards">
                {x.widget.results.map((r) => (
                  <BrowseResultCard key={r.resultId} result={r} />
                ))}
              </CardGrid>
            )}
            {x.role === 'assistant' && x.widget?.kind === 'map' && (
              <div data-testid="chat-widget-map" className="relative h-80 overflow-hidden rounded-md">
                <BrowseMap results={x.widget.results} />
              </div>
            )}
          </li>
        ))}
        {pending && <li className="text-muted">Looking…</li>}
      </ol>
      <form onSubmit={send} className="sticky bottom-4 flex gap-2">
        <input
          ref={input}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={500}
          placeholder="Ask anything about your town"
          aria-label="Message"
          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-2"
        />
        <Button type="submit" disabled={pending || !draft.trim()}>
          Send
        </Button>
      </form>
    </div>
  )
}
