import { useAiAdvisor } from '../hooks/useAiAdvisor';
import { useTranslation } from '../i18n/LanguageContext';

export function AiAdvisorTrigger({
  action,
  advisor,
  compact = false,
}) {
  const { t } = useTranslation();
  const { loading, result, errorMessage, isOpen, disabled, handleRequest, close } = advisor;

  const triggerLabel = loading
    ? t('ai.analyzing')
    : action === 'analyze_dish'
      ? t('ai.analyzeDish')
      : action === 'market_strategy'
        ? t('ai.marketStrategy')
        : t('ai.analyzeMenu');

  return (
    <div className="ai-trigger-row">
      <button
        type="button"
        onClick={handleRequest}
        disabled={loading || disabled}
        aria-busy={loading}
        className={compact ? 'btn ai-btn ai-btn-compact' : 'btn ai-btn'}
      >
        {result && isOpen && !loading ? t('ai.reanalyze') : triggerLabel}
      </button>

      {isOpen && (result || errorMessage) && !loading && (
        <button
          type="button"
          onClick={close}
          className="btn-link sale-action-btn"
        >
          {t('ai.hide')}
        </button>
      )}
    </div>
  );
}

export function AiAdvisorResult({ advisor, attached = false, title = null }) {
  const { t } = useTranslation();
  const { result, errorMessage, isOpen } = advisor;

  if (!isOpen || (!result && !errorMessage)) {
    return null;
  }

  const attachedClass = attached ? ' ai-panel-attached' : '';

  if (errorMessage) {
    return (
      <div className={`ai-panel ai-panel-error${attachedClass}`} role="alert">
        <p className="profit-negative">{errorMessage}</p>
      </div>
    );
  }

  return (
    <div className={`ai-panel${attachedClass}`}>
      <div className="row-between ai-panel-header">
        <span className="font-medium">{title || t('ai.title')}</span>
        {result.cached && <span className="ai-badge">{t('ai.cached')}</span>}
      </div>

      <p className="ai-summary">{result.advice.summary}</p>

      {result.advice.marginAssessment && (
        <p className="ai-detail">
          <strong className="ai-detail-label">{t('ai.marginLabel')}: </strong>
          {result.advice.marginAssessment}
        </p>
      )}

      {result.advice.suggestions.length > 0 && (
        <div className="ai-suggestions-block">
          <p className="ai-detail-label">{t('ai.suggestionsLabel')}</p>
          <ul className="ai-suggestions">
            {result.advice.suggestions.map((suggestion, index) => (
              <li key={index}>{suggestion}</li>
            ))}
          </ul>
        </div>
      )}

      {result.advice.pricingNote && (
        <p className="ai-note">{result.advice.pricingNote}</p>
      )}
    </div>
  );
}

export default function AiAdvisorPanel({
  action,
  dishId = null,
  currency,
  disabled = false,
  compact = false,
}) {
  const advisor = useAiAdvisor({ action, dishId, currency, disabled });

  return (
    <div className={compact ? 'ai-section ai-section-compact' : 'ai-section'}>
      <AiAdvisorTrigger action={action} advisor={advisor} compact={compact} />
      <AiAdvisorResult advisor={advisor} />
    </div>
  );
}
