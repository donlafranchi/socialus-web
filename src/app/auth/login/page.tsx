// Sign-in happens in the chat window, by phone and texted code (rule.sign-in-phone-and-code-only,
// proposed 2026-12-09). The emailed code is gone. This address stays because every "sign in first"
// link in the app points here: it opens the front door on the phone step, carrying where to go after.
import { redirect } from 'next/navigation'
import { safeNext } from '@/lib/safe-next'

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams
  const safe = safeNext(next, '')
  redirect(safe && safe !== '/' ? `/?join=1&next=${encodeURIComponent(safe)}` : '/?join=1')
}
