// What sign-up collects, and nothing else: display name and zip, plus the 18+ confirmation. The
// phone is the login. No legal name, no email, no password (concept.member;
// guideline.onboarding-in-the-chat-window, proposed 2026-12-09). The zip is seen only by
// operators; the display name is public. Messages are placeholders ([public-is-draft]).

export interface SignupProfileInput {
  displayName: string
  zip: string
  adultConfirmed: boolean
}

export type SignupProfileField = keyof SignupProfileInput

export type SignupProfileResult =
  | { ok: true; value: SignupProfileInput }
  | { ok: false; field: SignupProfileField; message: string }

const ZIP = /^\d{5}$/

export function validateSignupProfile(input: SignupProfileInput): SignupProfileResult {
  const displayName = input.displayName?.trim() ?? ''
  const zip = input.zip?.trim() ?? ''
  if (displayName.length < 1 || displayName.length > 60) {
    return { ok: false, field: 'displayName', message: 'Add a display name (1–60 characters).' }
  }
  if (!ZIP.test(zip)) {
    return { ok: false, field: 'zip', message: 'Enter a 5-digit zip code.' }
  }
  if (input.adultConfirmed !== true) {
    return { ok: false, field: 'adultConfirmed', message: 'Please confirm you are 18 or older.' }
  }
  return { ok: true, value: { displayName, zip, adultConfirmed: true } }
}
