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

export default function AuthForm({ initialMode = 'signin', onRecoveryComplete }) {
  const { language, setLanguage, t } = useTranslation();
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (initialMode === 'recovery') {
      setMode('recovery');
      setPassword('');
      setConfirmPassword('');
      setError('');
      setNotice('');
    }
  }, [initialMode]);

  const nextLanguage = LANGUAGES.find((l) => l !== language) ?? 'en';
  const nextLanguageLabel = t(`language.name.${nextLanguage}`);
  const themeLabel = t(theme === 'dark' ? 'theme.toLight' : 'theme.toDark');

  const switchMode = (nextMode) => {
    if (loading) return;
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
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
          <input
            type="password"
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
            className="input"
            disabled={loading}
            required
          />
        )}

        {(mode === 'signup' || mode === 'recovery') && (
          <input
            type="password"
            autoComplete="new-password"
            placeholder={t('auth.confirmPasswordPlaceholder')}
            aria-label={t('auth.confirmPasswordPlaceholder')}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="input"
            disabled={loading}
            required
          />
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
              <button
                type="button"
                className="btn-link"
                onClick={() => switchMode('signup')}
                disabled={loading}
              >
                {t('auth.toSignupLink')}
              </button>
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
