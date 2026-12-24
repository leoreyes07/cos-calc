import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useTheme } from '../hooks/useTheme';
import { useTranslation } from '../i18n/LanguageContext';
import { LANGUAGES } from '../i18n/translations';
import {
  MIN_PASSWORD_LENGTH,
  mapAuthErrorToKey,
  validateAuthForm,
} from '../utils/authValidation';

const ALLOW_PUBLIC_SIGNUP =
  String(import.meta.env.VITE_ALLOW_PUBLIC_SIGNUP ?? '').toLowerCase() === 'true';

function EyeIcon({ visible }) {
  if (visible) {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );
  }

  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 10.5c2.2 3.2 5.3 4.8 9 4.8s6.8-1.6 9-4.8" />
      <line x1="6.5" y1="14.2" x2="4.8" y2="17" />
      <line x1="12" y1="15.3" x2="12" y2="18.6" />
      <line x1="17.5" y1="14.2" x2="19.2" y2="17" />
    </svg>
  );
}

export default function AuthForm({ initialMode = 'signin', onRecoveryComplete }) {
  const { language, setLanguage, t } = useTranslation();
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (initialMode === 'recovery') {
      setMode('recovery');
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setShowConfirmPassword(false);
      setError('');
      setNotice('');
    }
  }, [initialMode]);

  const nextLanguage = LANGUAGES.find((l) => l !== language) ?? 'en';
  const nextLanguageLabel = t(`language.name.${nextLanguage}`);
  const themeLabel = t(theme === 'dark' ? 'theme.toLight' : 'theme.toDark');

  const switchMode = (nextMode) => {
    if (loading) return;
    if (nextMode === 'signup' && !ALLOW_PUBLIC_SIGNUP) return;
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setError('');
    setNotice('');
  };

  const handleCancelRecovery = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore signOut failure and still exit recovery UI cleanly
    } finally {
      setLoading(false);
    }
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    onRecoveryComplete?.();
    setMode('signin');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setError('');
    setNotice('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;

    const validation = validateAuthForm({ mode, email, password, confirmPassword });
    if (!validation.valid) {
      setError(t(validation.errorKey, { min: MIN_PASSWORD_LENGTH }));
      setNotice('');
      return;
    }

    setLoading(true);
    setError('');
    setNotice('');

    try {
      if (mode === 'signin') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: validation.email,
          password,
        });
        if (signInError) {
          setError(t(mapAuthErrorToKey(signInError), { min: MIN_PASSWORD_LENGTH }));
        }
      } else if (mode === 'signup') {
        if (!ALLOW_PUBLIC_SIGNUP) {
          setError(t('auth.errorGeneric'));
          return;
        }
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: validation.email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
          },
        });
        if (signUpError) {
          setError(t(mapAuthErrorToKey(signUpError), { min: MIN_PASSWORD_LENGTH }));
        } else if (!data?.session) {
          setPassword('');
          setConfirmPassword('');
          setNotice(t('auth.signupCheckEmail'));
        }
      } else if (mode === 'forgot') {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          validation.email,
          { redirectTo: window.location.origin }
        );
        if (resetError) {
          const mappedKey = mapAuthErrorToKey(resetError);
          if (mappedKey === 'auth.errorRateLimited') {
            setError(t(mappedKey));
          } else {
            setNotice(t('auth.forgotEmailSent'));
          }
        } else {
          setNotice(t('auth.forgotEmailSent'));
        }
      } else if (mode === 'recovery') {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) {
          setError(t(mapAuthErrorToKey(updateError), { min: MIN_PASSWORD_LENGTH }));
        } else {
          setPassword('');
          setConfirmPassword('');
          if (window.location.hash) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
          onRecoveryComplete?.();
        }
      }
    } catch {
      setError(t('auth.errorGeneric'));
    } finally {
      setLoading(false);
    }
  };

  const subtitleKey =
    mode === 'signup'
      ? 'auth.signupSubtitle'
      : mode === 'forgot'
        ? 'auth.forgotSubtitle'
        : mode === 'recovery'
          ? 'auth.recoverySubtitle'
          : 'auth.signinSubtitle';

  const submitLabelKey =
    mode === 'signup'
      ? loading
        ? 'auth.signingUp'
        : 'auth.signupButton'
      : mode === 'forgot'
        ? loading
          ? 'auth.sendingReset'
          : 'auth.forgotButton'
        : mode === 'recovery'
          ? loading
            ? 'auth.updatingPassword'
            : 'auth.recoveryButton'
          : loading
            ? 'auth.signingIn'
            : 'auth.signinButton';

  return (
    <div className="main-content auth-shell">
      <form onSubmit={handleSubmit} className="card stack-sm" noValidate>
        <div className="row-between auth-header-row">
          <h1 className="brand-title">cos-calc</h1>
          <div className="header-utilities">
            <button
              type="button"
              onClick={() => setLanguage(nextLanguage)}
              className="btn btn-secondary btn-util"
              aria-label={t('language.switch', { label: nextLanguageLabel })}
              title={t('language.switch', { label: nextLanguageLabel })}
            >
              {nextLanguage.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-secondary btn-util"
              aria-label={themeLabel}
              title={themeLabel}
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
          </div>
        </div>

        <p className="empty-state">{t(subtitleKey)}</p>

        {mode !== 'recovery' && (
          <input
            type="email"
            autoComplete="email"
            placeholder={t('auth.emailPlaceholder')}
            aria-label={t('auth.emailPlaceholder')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input"
            disabled={loading}
            required
          />
        )}

        {mode !== 'forgot' && (
          <div className="password-input-wrap">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              placeholder={
                mode === 'recovery'
                  ? t('auth.newPasswordPlaceholder')
                  : t('auth.passwordPlaceholder')
              }
              aria-label={
                mode === 'recovery'
                  ? t('auth.newPasswordPlaceholder')
                  : t('auth.passwordPlaceholder')
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input password-input"
              disabled={loading}
              required
            />
            <button
              type="button"
              className="password-toggle-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={t(showPassword ? 'auth.hidePassword' : 'auth.showPassword')}
              title={t(showPassword ? 'auth.hidePassword' : 'auth.showPassword')}
              disabled={loading}
            >
              <EyeIcon visible={showPassword} />
            </button>
          </div>
        )}

        {(mode === 'signup' || mode === 'recovery') && (
          <div className="password-input-wrap">
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder={t('auth.confirmPasswordPlaceholder')}
              aria-label={t('auth.confirmPasswordPlaceholder')}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="input password-input"
              disabled={loading}
              required
            />
            <button
              type="button"
              className="password-toggle-btn"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={t(showConfirmPassword ? 'auth.hidePassword' : 'auth.showPassword')}
              title={t(showConfirmPassword ? 'auth.hidePassword' : 'auth.showPassword')}
              disabled={loading}
            >
              <EyeIcon visible={showConfirmPassword} />
            </button>
          </div>
        )}

        {error && (
          <p className="profit-negative" role="alert">
            {error}
          </p>
        )}

        {notice && (
          <p className="auth-notice" role="status">
            {notice}
          </p>
        )}

        <button type="submit" disabled={loading} className="btn btn-primary">
          {t(submitLabelKey)}
        </button>

        <div className="auth-footer-links">
          {mode === 'signin' && (
            <>
              <button
                type="button"
                className="btn-link"
                onClick={() => switchMode('forgot')}
                disabled={loading}
              >
                {t('auth.forgotLink')}
              </button>
              {ALLOW_PUBLIC_SIGNUP && (
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => switchMode('signup')}
                  disabled={loading}
                >
                  {t('auth.toSignupLink')}
                </button>
              )}
            </>
          )}

          {(mode === 'signup' || mode === 'forgot') && (
            <button
              type="button"
              className="btn-link"
              onClick={() => switchMode('signin')}
              disabled={loading}
            >
              {t('auth.backToSigninLink')}
            </button>
          )}

          {mode === 'recovery' && (
            <button
              type="button"
              className="btn-link"
              onClick={handleCancelRecovery}
              disabled={loading}
            >
              {t('auth.backToSigninLink')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
