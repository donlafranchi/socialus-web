// Sign-up collects display name and zip, plus the 18+ box. No legal name (concept.member).

import { describe, it, expect } from 'vitest'
import { validateSignupProfile } from './profile'

const ok = { displayName: 'Maya', zip: '95819', adultConfirmed: true }

describe('validateSignupProfile', () => {
  it('accepts the two fields and the 18+ confirmation, trimmed', () => {
    expect(validateSignupProfile({ ...ok, displayName: ' Maya ', zip: ' 95819 ' })).toEqual({ ok: true, value: ok })
  })

  it('asks for no legal name, and keeps none that is sent', () => {
    const res = validateSignupProfile({ ...ok, legalName: 'Maya Rivera' } as typeof ok)
    expect(res).toEqual({ ok: true, value: ok })
  })

  it('wants a display name of 1–60 characters', () => {
    expect(validateSignupProfile({ ...ok, displayName: '' })).toMatchObject({ ok: false, field: 'displayName' })
    expect(validateSignupProfile({ ...ok, displayName: 'x'.repeat(61) })).toMatchObject({ ok: false, field: 'displayName' })
  })

  it.each(['9581', '958190', 'abcde', '95819-1234', ''])('refuses the zip %j', (zip) => {
    expect(validateSignupProfile({ ...ok, zip })).toMatchObject({ ok: false, field: 'zip' })
  })

  it('refuses without the 18+ confirmation', () => {
    expect(validateSignupProfile({ ...ok, adultConfirmed: false })).toMatchObject({ ok: false, field: 'adultConfirmed' })
  })

  it('reports the first problem in the order the card asks', () => {
    expect(validateSignupProfile({ displayName: '', zip: '', adultConfirmed: false })).toMatchObject({ field: 'displayName' })
  })
})
