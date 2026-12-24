export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

const MAX_EMAIL_LENGTH = 254;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function isValidEmail(value) {
  const email = normalizeEmail(value);
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && EMAIL_REGEX.test(email);
}

export function validateAuthForm({ mode, email = '', password = '', confirmPassword = '' } = {}) {
  const cleanedEmail = normalizeEmail(email);
  const rawPassword = typeof password === 'string' ? password : '';
  const rawConfirm = typeof confirmPassword === 'string' ? confirmPassword : '';

  if (mode === 'signin' || mode === 'signup' || mode === 'forgot') {
    if (!isValidEmail(cleanedEmail)) {
      return { valid: false, errorKey: 'auth.errorInvalidEmail', email: cleanedEmail };
    }
  }

  if (mode === 'signin') {
    if (rawPassword.length === 0) {
      return { valid: false, errorKey: 'auth.errorPasswordRequired', email: cleanedEmail };
    }
    return { valid: true, errorKey: null, email: cleanedEmail };
  }

  if (mode === 'forgot') {
    return { valid: true, errorKey: null, email: cleanedEmail };
  }

  if (mode === 'signup' || mode === 'recovery') {
    if (rawPassword.length < MIN_PASSWORD_LENGTH) {
      return { valid: false, errorKey: 'auth.errorPasswordTooShort', email: cleanedEmail };
    }
    if (rawPassword.length > MAX_PASSWORD_LENGTH) {
      return { valid: false, errorKey: 'auth.errorPasswordTooLong', email: cleanedEmail };
    }
    if (rawPassword !== rawConfirm) {
      return { valid: false, errorKey: 'auth.errorPasswordMismatch', email: cleanedEmail };
    }
    return { valid: true, errorKey: null, email: cleanedEmail };
  }

  return { valid: false, errorKey: 'auth.errorGeneric', email: cleanedEmail };
}

export function mapAuthErrorToKey(error) {
  if (!error || typeof error !== 'object') {
    return 'auth.errorGeneric';
  }

  const status = typeof error.status === 'number' ? error.status : 0;
  const code = String(error.code ?? '').toLowerCase();
  const message = String(error.message ?? '').toLowerCase();

  if (
    status === 429 ||
    code === 'over_request_rate_limit' ||
    code === 'over_email_send_rate_limit' ||
    message.includes('rate limit') ||
    message.includes('too many requests')
  ) {
    return 'auth.errorRateLimited';
  }

  if (code === 'invalid_credentials' || message.includes('invalid login credentials')) {
    return 'auth.errorInvalidCredentials';
  }

  if (code === 'email_not_confirmed' || message.includes('email not confirmed')) {
    return 'auth.errorEmailNotConfirmed';
  }

  if (
    code === 'user_already_exists' ||
    message.includes('user already registered') ||
    message.includes('already been registered')
  ) {
    return 'auth.errorUserAlreadyExists';
  }

  if (
    code === 'same_password' ||
    message.includes('same password') ||
    message.includes('different from the old password')
  ) {
    return 'auth.errorSamePassword';
  }

  if (
    code === 'weak_password' ||
    message.includes('weak password') ||
    message.includes('at least')
  ) {
    return 'auth.errorPasswordTooShort';
  }

  return 'auth.errorGeneric';
}
