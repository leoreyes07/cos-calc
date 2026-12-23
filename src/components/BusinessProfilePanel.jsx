import { useEffect, useState } from 'react';
import {
  DEFAULT_OPERATING_DAYS,
  OPERATION_MODELS,
  TARGET_SEGMENTS,
  normalizeBusinessProfileInput,
} from '../utils/businessProfile';
import { DEFAULT_EXCHANGE_RATE } from '../utils/calculations';
import { useTranslation } from '../i18n/LanguageContext';

export default function BusinessProfilePanel({
  profile,
  onSave,
  onClose,
  promptNotice = '',
}) {
  const { t } = useTranslation();
  const [businessType, setBusinessType] = useState(profile?.businessType || '');
  const [city, setCity] = useState(profile?.city || '');
  const [country, setCountry] = useState(profile?.country || '');
  const [operationModel, setOperationModel] = useState(profile?.operationModel || '');
  const [targetSegment, setTargetSegment] = useState(profile?.targetSegment || '');
  const [localNotes, setLocalNotes] = useState(profile?.localNotes || '');
  const [exchangeRate, setExchangeRate] = useState(
    String(profile?.exchangeRate ?? DEFAULT_EXCHANGE_RATE)
  );
  const [operatingDaysPerMonth, setOperatingDaysPerMonth] = useState(
    String(profile?.operatingDaysPerMonth ?? DEFAULT_OPERATING_DAYS)
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setBusinessType(profile?.businessType || '');
    setCity(profile?.city || '');
    setCountry(profile?.country || '');
    setOperationModel(profile?.operationModel || '');
    setTargetSegment(profile?.targetSegment || '');
    setLocalNotes(profile?.localNotes || '');
    setExchangeRate(String(profile?.exchangeRate ?? DEFAULT_EXCHANGE_RATE));
    setOperatingDaysPerMonth(String(profile?.operatingDaysPerMonth ?? DEFAULT_OPERATING_DAYS));
  }, [profile]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const candidate = {
      businessType,
      city,
      country,
      operationModel,
      targetSegment,
      localNotes,
      exchangeRate,
      operatingDaysPerMonth,
    };

    const { valid, errors } = normalizeBusinessProfileInput(candidate);
    if (!valid) {
      if (errors.exchangeRate || errors.operatingDaysPerMonth) {
        setFormError(t('businessProfile.paramsValidationError'));
      } else {
        setFormError(t('businessProfile.validationError'));
      }
      return;
    }

    setSaving(true);
    setFormError('');

    const result = await onSave(candidate);
    setSaving(false);

    if (result?.ok) {
      onClose();
    } else {
      setFormError(result?.error || t('businessProfile.saveError'));
    }
  };

  return (
    <form className="card business-profile-card" onSubmit={handleSubmit}>
      <div className="row-between">
        <h3 className="section-title" style={{ marginBottom: 0 }}>
          {t('businessProfile.title')}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="btn-link"
        >
          {t('common.cancel')}
        </button>
      </div>

      {promptNotice && (
        <p className="business-profile-hint">{promptNotice}</p>
      )}

      <div className="grid-3">
        <label className="business-profile-field">
          <span className="business-profile-label">{t('businessProfile.businessType')} *</span>
          <input
            type="text"
            className="input"
            value={businessType}
            onChange={(e) => setBusinessType(e.target.value)}
            placeholder={t('businessProfile.businessTypePlaceholder')}
            maxLength={80}
            required
          />
        </label>

        <label className="business-profile-field">
          <span className="business-profile-label">{t('businessProfile.city')} *</span>
          <input
            type="text"
            className="input"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder={t('businessProfile.cityPlaceholder')}
            maxLength={80}
            required
          />
        </label>

        <label className="business-profile-field">
          <span className="business-profile-label">{t('businessProfile.country')} *</span>
          <input
            type="text"
            className="input"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            placeholder={t('businessProfile.countryPlaceholder')}
            maxLength={80}
            required
          />
        </label>
      </div>

      <div className="business-profile-grid-2">
        <label className="business-profile-field">
          <span className="business-profile-label">{t('businessProfile.operationModel')}</span>
          <select
            className="select"
            value={operationModel}
            onChange={(e) => setOperationModel(e.target.value)}
          >
            <option value="">{t('businessProfile.optionalSelect')}</option>
            {OPERATION_MODELS.map((model) => (
              <option key={model} value={model}>
                {t(`businessProfile.op.${model}`)}
              </option>
            ))}
          </select>
        </label>

        <label className="business-profile-field">
          <span className="business-profile-label">{t('businessProfile.targetSegment')}</span>
          <select
            className="select"
            value={targetSegment}
            onChange={(e) => setTargetSegment(e.target.value)}
          >
            <option value="">{t('businessProfile.optionalSelect')}</option>
            {TARGET_SEGMENTS.map((segment) => (
              <option key={segment} value={segment}>
                {t(`businessProfile.seg.${segment}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="business-profile-grid-2">
        <label className="business-profile-field">
          <span className="business-profile-label">{t('businessProfile.exchangeRate')}</span>
          <input
            type="number"
            step="0.0001"
            min="0.0001"
            max="1000000"
            className="input"
            value={exchangeRate}
            onChange={(e) => setExchangeRate(e.target.value)}
            placeholder={t('businessProfile.exchangeRatePlaceholder')}
            required
          />
        </label>

        <label className="business-profile-field">
          <span className="business-profile-label">{t('businessProfile.operatingDays')}</span>
          <input
            type="number"
            step="1"
            min="1"
            max="31"
            className="input"
            value={operatingDaysPerMonth}
            onChange={(e) => setOperatingDaysPerMonth(e.target.value)}
            placeholder={t('businessProfile.operatingDaysPlaceholder')}
            required
          />
        </label>
      </div>

      <label className="business-profile-field">
        <span className="business-profile-label">{t('businessProfile.localNotes')}</span>
        <textarea
          className="input business-profile-textarea"
          value={localNotes}
          onChange={(e) => setLocalNotes(e.target.value)}
          placeholder={t('businessProfile.localNotesPlaceholder')}
          maxLength={300}
          rows={2}
        />
      </label>

      <p className="business-profile-privacy">{t('businessProfile.privacyNotice')}</p>

      {formError && (
        <p className="profit-negative" role="alert">
          {formError}
        </p>
      )}

      <div className="row-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? t('businessProfile.saving') : t('businessProfile.save')}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onClose}
          disabled={saving}
        >
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
