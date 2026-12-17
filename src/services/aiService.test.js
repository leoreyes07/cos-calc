import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAdvisorResponse, extractAdvisorError } from './aiAdvisorParser.js';

describe('aiService: response normalization and error extraction', () => {
  it('normalizes a valid structured advisor payload', () => {
    const result = normalizeAdvisorResponse({
      cached: true,
      model: 'gemini-3.5-flash-lite',
      remainingToday: 28,
      advice: {
        summary: 'Healthy margin on this cone.',
        marginAssessment: '72.0% gross margin is strong.',
        suggestions: ['Keep scoop weight consistent.', '', 123, 'Test a combo topping.'],
        pricingNote: 'Current price covers ingredient cost well.',
      },
    });

    assert.deepEqual(result, {
      cached: true,
      model: 'gemini-3.5-flash-lite',
      remainingToday: 28,
      advice: {
        summary: 'Healthy margin on this cone.',
        marginAssessment: '72.0% gross margin is strong.',
        suggestions: ['Keep scoop weight consistent.', 'Test a combo topping.'],
        pricingNote: 'Current price covers ingredient cost well.',
      },
    });
  });

  it('rejects malformed advisor payloads missing summary', () => {
    assert.throws(() => normalizeAdvisorResponse(null), /INVALID_AI_RESPONSE/);
    assert.throws(() => normalizeAdvisorResponse({ advice: {} }), /INVALID_AI_RESPONSE/);
  });

  it('extracts structured HTTP error codes and retryAfterSeconds from FunctionsHttpError', async () => {
    const mockError = {
      message: 'Edge Function returned a non-2xx status code',
      context: new Response(
        JSON.stringify({
          error: 'Too many AI requests per minute.',
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: 60,
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      ),
    };

    const parsed = await extractAdvisorError(mockError);
    assert.deepEqual(parsed, {
      status: 429,
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many AI requests per minute.',
      retryAfterSeconds: 60,
    });
  });

  it('handles 503 GEMINI_NOT_CONFIGURED and plain network errors safely', async () => {
    const notConfigured = await extractAdvisorError({
      context: new Response(
        JSON.stringify({ error: 'Missing key', code: 'GEMINI_NOT_CONFIGURED' }),
        { status: 503 }
      ),
    });
    assert.equal(notConfigured.status, 503);
    assert.equal(notConfigured.code, 'GEMINI_NOT_CONFIGURED');

    const networkErr = await extractAdvisorError(new Error('Failed to fetch'));
    assert.equal(networkErr.status, 0);
    assert.equal(networkErr.code, 'NETWORK_ERROR');
    assert.equal(networkErr.message, 'Failed to fetch');
  });
});
