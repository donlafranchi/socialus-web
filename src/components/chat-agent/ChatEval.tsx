'use client'

// #1666 One button that runs the chat agent's test set and lists each case: pass, miss, or no data to test.
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/Button'
import { runChatEvalAction } from '@/app/explore/chat/eval/actions'
import type { EvalRow } from '@/lib/chat-agent/eval'

const MARK: Record<EvalRow['status'], string> = { pass: '✓', miss: '✗', 'no data': '–', error: '!' }

export function ChatEval() {
  const [rows, setRows] = useState<EvalRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const run = () =>
    start(async () => {
      setError(null)
      const res = await runChatEvalAction()
      if (res.ok) setRows(res.rows)
      else setError(res.error)
    })

  const passed = rows?.filter((r) => r.status === 'pass').length ?? 0
  const tested = rows?.filter((r) => r.status === 'pass' || r.status === 'miss').length ?? 0

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6" data-testid="chat-eval">
      <p className="text-micro text-muted">Chat tests for builders. A run takes about a minute.</p>
      <Button onClick={run} disabled={pending}>
        {pending ? 'Running…' : 'Run the tests'}
      </Button>
      {error && <p className="text-danger">{error}</p>}
      {rows && (
        <>
          <p className="font-semibold">
            {passed} of {tested} found what Explore has
          </p>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {rows.map((r) => (
              <li key={r.name} data-status={r.status} className="rounded-md bg-surface-2 px-3 py-2">
                <p className="m-0 font-semibold">
                  {MARK[r.status]} {r.name}
                </p>
                <p className="m-0">“{r.ask}”</p>
                {r.status !== 'no data' && (
                  <p className="m-0 text-micro text-muted">
                    Searched {r.searched || 'nothing'} · Explore has {r.truth} · {r.shown ? 'shown' : 'not shown'}
                  </p>
                )}
                {r.answer && <p className="m-0 text-micro text-muted">{r.answer}</p>}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}
