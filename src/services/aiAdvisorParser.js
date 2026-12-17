export function normalizeAdvisorResponse(data) {
  if (!data || typeof data !== 'object' || !data.advice || typeof data.advice !== 'object') {
    throw new Error('INVALID_AI_RESPONSE');
  }

  const summary = typeof data.advice.summary === 'string' ? data.advice.summary.trim() : '';
  if (!summary) {
    throw new Error('INVALID_AI_RESPONSE');
  }

  const marginAssessment =
    typeof data.advice.marginAssessment === 'string' ? data.advice.marginAssessment.trim() : '';
  const pricingNote =
    typeof data.advice.pricingNote === 'string' ? data.advice.pricingNote.trim() : '';
  const suggestions = Array.isArray(data.advice.suggestions)
    ? data.advice.suggestions
        .filter((item) => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : [];

  return {
    cached: Boolean(data.cached),
    model: typeof data.model === 'string' ? data.model : '',
    remainingToday:
      typeof data.remainingToday === 'number' && Number.isFinite(data.remainingToday)
        ? data.remainingToday
        : null,
    advice: {
      summary,
      marginAssessment,
      suggestions,
      pricingNote,
    },
  };
}

export async function extractAdvisorError(error) {
  const response = error?.context;
  if (response && typeof response.status === 'number') {
    let payload = null;
    try {
      payload = await response.clone().json();
    } catch {
      payload = null;
    }

    return {
      status: response.status,
      code: typeof payload?.code === 'string' ? payload.code : 'EDGE_FUNCTION_ERROR',
      message:
        typeof payload?.error === 'string' && payload.error.trim()
          ? payload.error.trim()
          : error?.message || 'AI request failed',
      retryAfterSeconds:
        typeof payload?.retryAfterSeconds === 'number' ? payload.retryAfterSeconds : null,
    };
  }

  return {
    status: 0,
    code: 'NETWORK_ERROR',
    message: error?.message || 'Network error',
    retryAfterSeconds: null,
  };
}
