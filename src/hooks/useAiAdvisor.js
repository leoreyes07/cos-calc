import { useState } from 'react';
import {
  requestDishAdvice,
  requestMarketStrategy,
  requestMenuSummary,
} from '../services/aiService';
import { useTranslation } from '../i18n/LanguageContext';

export function useAiAdvisor({
  action,
  dishId = null,
  currency,
  disabled = false,
  onProfileRequired = null,
}) {
  const { language, t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  const handleRequest = async () => {
    if (loading || disabled) return;

    setLoading(true);
    setErrorMessage('');
    setIsOpen(true);

    try {
      let response;
      if (action === 'analyze_dish') {
        response = await requestDishAdvice({ dishId, currency, language });
      } else if (action === 'market_strategy') {
        response = await requestMarketStrategy({ currency, language });
      } else {
        response = await requestMenuSummary({ currency, language });
      }
      setResult(response);
    } catch (err) {
      if (err?.code === 'BUSINESS_PROFILE_REQUIRED') {
        setErrorMessage(t('ai.businessProfileRequired'));
        if (typeof onProfileRequired === 'function') {
          onProfileRequired();
        }
      } else if (
        err?.status === 429 ||
        err?.code === 'RATE_LIMIT_EXCEEDED' ||
        err?.code === 'GEMINI_RATE_LIMITED'
      ) {
        setErrorMessage(t('ai.rateLimitError'));
      } else if (err?.status === 503 || err?.code === 'GEMINI_NOT_CONFIGURED') {
        setErrorMessage(t('ai.notConfiguredError'));
      } else {
        setErrorMessage(t('ai.genericError'));
      }
    } finally {
      setLoading(false);
    }
  };

  return {
    loading,
    result,
    errorMessage,
    isOpen,
    disabled,
    handleRequest,
    close: () => setIsOpen(false),
  };
}
