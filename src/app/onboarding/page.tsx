// Onboarding happens in the chat window at `/` now (guideline.onboarding-in-the-chat-window,
// proposed 2026-12-09): the phone step and the one sign-up card. Kept so older links work.
import { redirect } from 'next/navigation'

export default function OnboardingPage() {
  redirect('/')
}
