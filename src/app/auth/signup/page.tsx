// Sign-up and sign-in are one door: the phone step in the chat window. Kept so older links work.
import { redirect } from 'next/navigation'
import { safeNext } from '@/lib/safe-next'

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams
  const safe = safeNext(next, '')
  redirect(safe && safe !== '/' ? `/?join=1&next=${encodeURIComponent(safe)}` : '/?join=1')
}
