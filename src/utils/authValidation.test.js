import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  normalizeEmail,
  isValidEmail,
  validateAuthForm,
  mapAuthErrorToKey,
} from './authValidation.js';

describe('authValidation: email, password, and mode validation', () => {
  it('normalizes and validates email addresses cleanly', () => {
    assert.equal(normalizeEmail('  Owner@Example.COM  '), 'owner@example.com');
    assert.equal(isValidEmail('owner@example.com'), true);
    assert.equal(isValidEmail('owner+pilot@sub.domain.co'), true);
    assert.equal(isValidEmail('invalid-email'), false);
    assert.equal(isValidEmail('owner@localhost'), false);
    assert.equal(isValidEmail(''), false);
  });

  it('validates signin requiring a valid email and non-empty password', () => {
    const badEmail = validateAuthForm({ mode: 'signin', email: 'nope', password: 'secret' });
    assert.equal(badEmail.valid, false);
    assert.equal(badEmail.errorKey, 'auth.errorInvalidEmail');

    const emptyPass = validateAuthForm({ mode: 'signin', email: 'a@b.co', password: '' });
    assert.equal(emptyPass.valid, false);
    assert.equal(emptyPass.errorKey, 'auth.errorPasswordRequired');

    const ok = validateAuthForm({ mode: 'signin', email: '  A@B.co ', password: 'x' });
    assert.equal(ok.valid, true);
    assert.equal(ok.email, 'a@b.co');
    assert.equal(ok.errorKey, null);
  });

  it('enforces minimum/maximum password length and confirmation match on signup', () => {
    assert.equal(MIN_PASSWORD_LENGTH, 8);
    assert.equal(MAX_PASSWORD_LENGTH, 128);

    const tooShort = validateAuthForm({
      mode: 'signup',
      email: 'owner@example.com',
      password: '1234567',
      confirmPassword: '1234567',
    });
    assert.equal(tooShort.valid, false);
    assert.equal(tooShort.errorKey, 'auth.errorPasswordTooShort');

    const mismatch = validateAuthForm({
      mode: 'signup',
      email: 'owner@example.com',
      password: 'Password123',
      confirmPassword: 'Password124',
    });
    assert.equal(mismatch.valid, false);
    assert.equal(mismatch.errorKey, 'auth.errorPasswordMismatch');

    const tooLong = validateAuthForm({
      mode: 'signup',
      email: 'owner@example.com',
      password: 'a'.repeat(129),
      confirmPassword: 'a'.repeat(129),
    });
    assert.equal(tooLong.valid, false);
    assert.equal(tooLong.errorKey, 'auth.errorPasswordTooLong');

    const valid = validateAuthForm({
      mode: 'signup',
      email: 'Owner@Example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(valid.valid, true);
    assert.equal(valid.email, 'owner@example.com');
  });

  it('validates forgot-password (email only) and recovery (new password + confirm only)', () => {
    const forgotOk = validateAuthForm({ mode: 'forgot', email: 'owner@example.com' });
    assert.equal(forgotOk.valid, true);

    const forgotBad = validateAuthForm({ mode: 'forgot', email: 'bad' });
    assert.equal(forgotBad.valid, false);
    assert.equal(forgotBad.errorKey, 'auth.errorInvalidEmail');

    const recoveryBad = validateAuthForm({
      mode: 'recovery',
      password: 'short',
      confirmPassword: 'short',
    });
    assert.equal(recoveryBad.valid, false);
    assert.equal(recoveryBad.errorKey, 'auth.errorPasswordTooShort');

    const recoveryOk = validateAuthForm({
      mode: 'recovery',
      password: 'NewStrongPassword1',
      confirmPassword: 'NewStrongPassword1',
    });
    assert.equal(recoveryOk.valid, true);
  });
});

describe('authValidation: Supabase Auth error mapping', () => {
  it('maps known Supabase Auth errors to stable i18n keys and falls back safely', () => {
    assert.equal(
      mapAuthErrorToKey({ message: 'Invalid login credentials' }),
      'auth.errorInvalidCredentials'
    );
    assert.equal(
      mapAuthErrorToKey({ message: 'Email not confirmed' }),
      'auth.errorEmailNotConfirmed'
    );
    assert.equal(
      mapAuthErrorToKey({ message: 'User already registered' }),
      'auth.errorUserAlreadyExists'
    );
    assert.equal(
      mapAuthErrorToKey({ status: 429, message: 'Email rate limit exceeded' }),
      'auth.errorRateLimited'
    );
    assert.equal(
      mapAuthErrorToKey({ message: 'New password should be different from the old password.' }),
      'auth.errorSamePassword'
    );
    assert.equal(mapAuthErrorToKey({ message: 'Some unexpected server trace' }), 'auth.errorGeneric');
    assert.equal(mapAuthErrorToKey(null), 'auth.errorGeneric');
  });
});
