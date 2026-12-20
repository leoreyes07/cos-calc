import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../i18n/LanguageContext';
import { fetchChatMessages } from '../services/cosCalcService';
import { sendChatMessage } from '../services/aiService';
import {
  MAX_CHAT_MESSAGE_LENGTH,
  validateChatMessage,
} from '../utils/chatHelpers';

function formatTimestamp(isoString, language) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  try {
    return new Intl.DateTimeFormat(language === 'es' ? 'es' : 'en', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '';
  }
}

function formatSessionDate(isoString, language) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  try {
    return new Intl.DateTimeFormat(language === 'es' ? 'es' : 'en', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

function resolveChatErrorMessage(err, t) {
  const status = err?.status;
  const code = err?.code;

  if (
    status === 429 ||
    code === 'RATE_LIMIT_EXCEEDED' ||
    code === 'GEMINI_RATE_LIMITED' ||
    code === 'AI_RATE_LIMITED'
  ) {
    return t('ai.rateLimitError');
  }

  if (
    status === 503 ||
    code === 'GEMINI_NOT_CONFIGURED' ||
    code === 'AI_NOT_CONFIGURED' ||
    code === 'AI_PROVIDER_UNSUPPORTED'
  ) {
    return t('ai.notConfiguredError');
  }

  if (status === 404) {
    return t('chat.sessionNotFoundError');
  }

  if (code === 'INVALID_CHAT_MESSAGE') {
    return t('chat.invalidMessageError');
  }

  return t('chat.genericError');
}

export default function AiChat({
  dishes,
  businessProfile,
  salesSummary,
  monthlySnapshots,
  chatSessions,
  onSessionUpdated,
  onDeleteSession,
  currency,
}) {
  const { language, t } = useTranslation();
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [remainingToday, setRemainingToday] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingSessionId, setDeletingSessionId] = useState(null);

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const skipFetchForSessionRef = useRef(null);
  const tRef = useRef(t);
  tRef.current = t;

  const activeSession = chatSessions.find((s) => s.id === activeSessionId) || null;

  useEffect(() => {
    if (!activeSessionId) {
      setMessages([]);
      setLoadingMessages(false);
      return;
    }

    if (skipFetchForSessionRef.current === activeSessionId) {
      skipFetchForSessionRef.current = null;
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setErrorMessage('');

    fetchChatMessages(activeSessionId)
      .then((loaded) => {
        if (!cancelled) {
          setMessages(loaded);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMessages([]);
          setErrorMessage(tRef.current('chat.loadMessagesError'));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingMessages(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeSessionId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleStartNewConversation = () => {
    if (sending) return;
    setActiveSessionId(null);
    setMessages([]);
    setErrorMessage('');
    setConfirmDeleteId(null);
    textareaRef.current?.focus();
  };

  const handleSelectSession = (sessionId) => {
    if (sending || sessionId === activeSessionId) return;
    setConfirmDeleteId(null);
    setErrorMessage('');
    setActiveSessionId(sessionId);
  };

  const handleUseStarter = (promptText) => {
    if (sending) return;
    setInput(promptText);
    setErrorMessage('');
    textareaRef.current?.focus();
  };

  const handleDeleteSessionConfirm = async (sessionId) => {
    if (deletingSessionId || sending) return;
    setDeletingSessionId(sessionId);
    setErrorMessage('');

    const result = await onDeleteSession(sessionId);
    setDeletingSessionId(null);
    setConfirmDeleteId(null);

    if (!result?.ok) {
      setErrorMessage(t('chat.deleteSessionError'));
      return;
    }

    if (activeSessionId === sessionId) {
      setActiveSessionId(null);
      setMessages([]);
    }
  };

  const handleSend = async (e) => {
    if (e) e.preventDefault();
    if (sending || loadingMessages) return;

    const validation = validateChatMessage(input);
    if (!validation.valid) {
      setErrorMessage(
        validation.error === 'too_long'
          ? t('chat.tooLongError', { max: MAX_CHAT_MESSAGE_LENGTH })
          : t('chat.emptyMessageError')
      );
      return;
    }

    const cleaned = validation.cleaned;
    const pendingId = `pending-${Date.now()}`;
    const optimisticUserMsg = {
      id: pendingId,
      sessionId: activeSessionId,
      role: 'user',
      content: cleaned,
      provider: null,
      model: null,
      createdAt: new Date().toISOString(),
      pending: true,
    };

    setSending(true);
    setErrorMessage('');
    setInput('');
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const response = await sendChatMessage({
        sessionId: activeSessionId || undefined,
        message: cleaned,
        currency,
        language,
      });

      if (response.session.id !== activeSessionId) {
        skipFetchForSessionRef.current = response.session.id;
        setActiveSessionId(response.session.id);
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== pendingId),
        response.userMessage,
        response.assistantMessage,
      ]);

      if (response.remainingToday !== null) {
        setRemainingToday(response.remainingToday);
      }

      onSessionUpdated(response.session);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== pendingId));
      setInput(cleaned);
      setErrorMessage(resolveChatErrorMessage(err, t));
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const starterPrompts = [
    t('chat.starter1'),
    t('chat.starter2'),
    t('chat.starter3'),
  ];

  const profileContextLabel = businessProfile?.businessType
    ? `${businessProfile.businessType}${businessProfile.city ? ` (${businessProfile.city})` : ''}`
    : t('chat.contextNoProfile');

  const salesContextLabel =
    monthlySnapshots.length > 0
      ? t('chat.contextSalesMonths', { count: monthlySnapshots.length })
      : salesSummary
        ? t('sales.activeBadge')
        : t('chat.contextNoSales');

  return (
    <div className="chat-layout">
      <aside className="card chat-sidebar">
        <div className="row-between chat-sidebar-header">
          <h2 className="section-title">{t('chat.conversationsTitle')}</h2>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleStartNewConversation}
            disabled={sending}
          >
            {t('chat.newConversation')}
          </button>
        </div>

        <p className="chat-sidebar-hint">{t('chat.resumeHint')}</p>

        {chatSessions.length === 0 ? (
          <div className="chat-sidebar-empty">{t('chat.noConversations')}</div>
        ) : (
          <ul className="chat-session-list">
            {chatSessions.map((sessionItem) => {
              const isActive = sessionItem.id === activeSessionId;
              const isConfirming = confirmDeleteId === sessionItem.id;
              const isDeleting = deletingSessionId === sessionItem.id;

              return (
                <li
                  key={sessionItem.id}
                  className={`chat-session-item ${isActive ? 'active' : ''}`}
                >
                  <button
                    type="button"
                    className="chat-session-select"
                    onClick={() => handleSelectSession(sessionItem.id)}
                    disabled={sending || isDeleting}
                  >
                    <span className="chat-session-title">{sessionItem.title}</span>
                    <span className="chat-session-date">
                      {formatSessionDate(sessionItem.updatedAt, language)}
                    </span>
                  </button>

                  {isConfirming ? (
                    <div className="chat-session-confirm">
                      <button
                        type="button"
                        className="btn-link btn-link-danger"
                        onClick={() => handleDeleteSessionConfirm(sessionItem.id)}
                        disabled={isDeleting || sending}
                      >
                        {isDeleting ? t('sales.deleting') : t('common.delete')}
                      </button>
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={isDeleting}
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn-link btn-link-danger chat-session-delete"
                      onClick={() => setConfirmDeleteId(sessionItem.id)}
                      disabled={sending || Boolean(deletingSessionId)}
                      aria-label={t('chat.deleteConversationAria', {
                        title: sessionItem.title,
                      })}
                      title={t('common.delete')}
                    >
                      {t('common.remove')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <section className="card chat-main">
        <div className="chat-main-header">
          <div>
            <h2 className="section-title">
              {activeSession ? activeSession.title : t('chat.title')}
            </h2>
            <p className="chat-subtitle">{t('chat.subtitle')}</p>
          </div>
          <div className="chat-context-badges">
            <span className="business-profile-badge">
              {t('chat.contextDishes', { count: dishes.length })}
            </span>
            <span className="business-profile-badge">{profileContextLabel}</span>
            <span
              className={
                monthlySnapshots.length > 0 || salesSummary
                  ? 'ai-badge'
                  : 'business-profile-badge'
              }
            >
              {salesContextLabel}
            </span>
            {remainingToday !== null && (
              <span className="business-profile-badge">
                {t('chat.remainingToday', { count: remainingToday })}
              </span>
            )}
          </div>
        </div>

        <div className="chat-messages" role="log" aria-live="polite">
          {loadingMessages ? (
            <div className="chat-empty-state">{t('chat.loadingMessages')}</div>
          ) : messages.length === 0 ? (
            <div className="chat-empty-state">
              <p className="chat-empty-title">{t('chat.emptyTitle')}</p>
              <p className="chat-empty-body">{t('chat.emptyBody')}</p>
              <div className="chat-starters">
                {starterPrompts.map((promptText) => (
                  <button
                    key={promptText}
                    type="button"
                    className="btn ai-btn chat-starter-btn"
                    onClick={() => handleUseStarter(promptText)}
                    disabled={sending}
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) => (
                <article
                  key={msg.id}
                  className={`chat-bubble ${
                    msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'
                  }`}
                >
                  <div className="chat-bubble-meta">
                    <span className="chat-bubble-role">
                      {msg.role === 'user'
                        ? t('chat.roleUser')
                        : t('chat.roleAssistant')}
                    </span>
                    <span className="chat-bubble-time">
                      {formatTimestamp(msg.createdAt, language)}
                    </span>
                  </div>
                  <div className="chat-bubble-body">{msg.content}</div>
                  {msg.role === 'assistant' && (msg.provider || msg.model) && (
                    <div className="chat-bubble-provider">
                      {[msg.provider, msg.model].filter(Boolean).join(' / ')}
                    </div>
                  )}
                </article>
              ))}
              {sending && (
                <div className="chat-bubble chat-bubble-assistant chat-bubble-thinking">
                  {t('chat.thinking')}
                </div>
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {errorMessage && (
          <div className="ai-panel ai-panel-error chat-error" role="alert">
            <p className="profit-negative">{errorMessage}</p>
          </div>
        )}

        <form className="chat-composer" onSubmit={handleSend}>
          <textarea
            ref={textareaRef}
            className="input chat-textarea"
            rows={3}
            maxLength={MAX_CHAT_MESSAGE_LENGTH}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (errorMessage) setErrorMessage('');
            }}
            onKeyDown={handleKeyDown}
            placeholder={t('chat.inputPlaceholder')}
            aria-label={t('chat.inputLabel')}
            disabled={sending || loadingMessages}
          />
          <div className="chat-composer-footer">
            <div className="chat-composer-meta">
              <span className="chat-char-count">
                {input.length}/{MAX_CHAT_MESSAGE_LENGTH}
              </span>
              <span className="business-profile-privacy">
                {t('chat.privacyNotice')}
              </span>
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={sending || loadingMessages || !input.trim()}
            >
              {sending ? t('chat.sending') : t('chat.send')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
