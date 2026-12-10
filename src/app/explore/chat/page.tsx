// #1666 The chat agent, for testing, under Explore so it takes no top-level word a Page could want. Behind the `chat-agent` flag: with no database row it is on for signed-in
// builders and the operator only, so everyone else gets a 404.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { flagOn } from '@/lib/flags/check'
import { chatAgentModel, chatAgentProvider } from '@/lib/chat-agent/config'
import { ChatAgent } from '@/components/chat-agent/ChatAgent'

export const metadata: Metadata = { title: 'Chat — SocialUs', robots: { index: false, follow: false } }

export default async function ChatPage() {
  if (!(await flagOn('chat-agent'))) notFound()
  return <ChatAgent model={`${chatAgentProvider()} · ${chatAgentModel()}`} />
}
