import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validateSignupInput,
  friendlyAuthError,
  evaluateSignupResponse,
} from '../src/lib/authHelpers.js'

test('Signup Authentication & Input Handling Test Suite', async (t) => {
  await t.test('1. Client-side input validation catches invalid or missing fields before network dispatch', () => {
    // Missing name
    const noName = validateSignupInput({ name: '', email: 'user@example.com', password: 'password123' })
    assert.equal(noName.isValid, false)
    assert.match(noName.error, /full name/i)

    // Missing email
    const noEmail = validateSignupInput({ name: 'Ravi Kumar', email: '', password: 'password123' })
    assert.equal(noEmail.isValid, false)
    assert.match(noEmail.error, /email address/i)

    // Malformed email
    const badEmail = validateSignupInput({ name: 'Ravi Kumar', email: 'invalid-email', password: 'password123' })
    assert.equal(badEmail.isValid, false)
    assert.match(badEmail.error, /valid email address/i)

    // Password too short (< 8 characters)
    const shortPass = validateSignupInput({ name: 'Ravi Kumar', email: 'user@example.com', password: '123' })
    assert.equal(shortPass.isValid, false)
    assert.match(shortPass.error, /8 characters/i)

    // Valid inputs
    const valid = validateSignupInput({ name: 'Ravi Kumar', email: 'user@example.com', password: 'securePassword123' })
    assert.equal(valid.isValid, true)
    assert.equal(valid.error, undefined)
  })

  await t.test('2. Duplicate email detection recognizes empty identities array without confusing users', () => {
    // Supabase anti-enumeration response: user returned with empty identities array
    const duplicateResponse = {
      signUpData: {
        user: {
          id: 'existing-user-uuid',
          email: 'duplicate@example.com',
          identities: [], // Empty identities array indicates duplicate account in Supabase
        },
        session: null,
      },
      signUpError: null,
    }

    const outcome = evaluateSignupResponse(duplicateResponse)
    assert.equal(outcome.outcome, 'duplicate')
    assert.match(outcome.error, /already exists.*logging in/i)
  })

  await t.test('3. Immediate authenticated session (auto-confirm flow) is handled smoothly', () => {
    const autoConfirmedResponse = {
      signUpData: {
        user: {
          id: 'new-user-uuid',
          email: 'newuser@example.com',
          identities: [{ id: 'ident-1', provider: 'email' }],
        },
        session: {
          access_token: 'fake-access-token',
          refresh_token: 'fake-refresh-token',
        },
      },
      signUpError: null,
    }

    const outcome = evaluateSignupResponse(autoConfirmedResponse)
    assert.equal(outcome.outcome, 'authenticated')
    assert.equal(outcome.user.id, 'new-user-uuid')
    assert.ok(outcome.session)
  })

  await t.test('4. Email confirmation required flow notifies user to verify', () => {
    const confirmationRequiredResponse = {
      signUpData: {
        user: {
          id: 'unconfirmed-user-uuid',
          email: 'verify@example.com',
          identities: [{ id: 'ident-2', provider: 'email' }],
        },
        session: null, // No session until confirmed
      },
      signUpError: null,
    }

    const outcome = evaluateSignupResponse(confirmationRequiredResponse)
    assert.equal(outcome.outcome, 'confirmation_required')
    assert.equal(outcome.user.id, 'unconfirmed-user-uuid')
  })

  await t.test('5. Friendly error mapping sanitizes all known Supabase and network errors safely', () => {
    // Rate limit
    assert.match(friendlyAuthError('over_email_send_rate_limit: rate limit exceeded'), /too many signup attempts/i)

    // Signups disabled
    assert.match(friendlyAuthError('Signups not allowed for this instance'), /disabled/i)

    // Weak password
    assert.match(friendlyAuthError('Password should be at least 8 characters'), /8 characters/i)

    // Network drop / offline
    assert.match(friendlyAuthError(new TypeError('Failed to fetch')), /internet connection/i)
    assert.match(friendlyAuthError('NetworkError when attempting to fetch resource'), /internet connection/i)

    // Server database error
    assert.match(friendlyAuthError('Database error saving new user'), /server error/i)

    // Unknown error never leaks raw sensitive information
    const unknownErr = friendlyAuthError('some internal postgres error relation "auth.users" failed constraint "fk_xyz"')
    assert.doesNotMatch(unknownErr, /relation|postgres|constraint|auth\.users/i)
    assert.match(unknownErr, /could not (create|complete)/i)
  })
})
