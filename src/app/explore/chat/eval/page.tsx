// #1666 The chat agent's test run, for builders: every post kind on real posts, plus asks meant to break it.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { flagOn } from '@/lib/flags/check'
import { ChatEval } from '@/components/chat-agent/ChatEval'

export const metadata: Metadata = { title: 'Chat tests — SocialUs', robots: { index: false, follow: false } }
export const maxDuration = 300

export default async function ChatEvalPage() {
  if (!(await flagOn('chat-agent'))) notFound()
  return <ChatEval />
}
