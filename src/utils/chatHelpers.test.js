import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CHAT_MESSAGE_LENGTH,
  validateChatMessage,
  mapChatSessionFromDb,
  mapChatMessageFromDb,
  normalizeChatResponse,
  upsertSessionInList,
} from './chatHelpers.js';

describe('chatHelpers: validation, mapping, and session ordering', () => {
  it('validates message length, trims whitespace, and strips NUL bytes', () => {
    assert.equal(MAX_CHAT_MESSAGE_LENGTH, 1000);

    const empty = validateChatMessage('   ');
    assert.equal(empty.valid, false);
    assert.equal(empty.error, 'empty');

    const tooLong = validateChatMessage('a'.repeat(1001));
    assert.equal(tooLong.valid, false);
    assert.equal(tooLong.error, 'too_long');

    const valid = validateChatMessage('  Hola\u0000 mundo  ');
    assert.equal(valid.valid, true);
    assert.equal(valid.cleaned, 'Hola mundo');
  });

  it('maps snake_case session and message rows to camelCase', () => {
    assert.equal(mapChatSessionFromDb(null), null);
    assert.equal(mapChatMessageFromDb(null), null);

    assert.deepEqual(
      mapChatSessionFromDb({
        id: 's1',
        title: 'Estrategia Octubre',
        created_at: '2026-10-01T10:00:00Z',
        updated_at: '2026-10-15T12:00:00Z',
      }),
      {
        id: 's1',
        title: 'Estrategia Octubre',
        createdAt: '2026-10-01T10:00:00Z',
        updatedAt: '2026-10-15T12:00:00Z',
      }
    );

    assert.deepEqual(
      mapChatMessageFromDb({
        id: 'm1',
        session_id: 's1',
        role: 'assistant',
        content: 'Sube el margen con combos.',
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        created_at: '2026-10-15T12:00:00Z',
      }),
      {
        id: 'm1',
        sessionId: 's1',
        role: 'assistant',
        content: 'Sube el margen con combos.',
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        createdAt: '2026-10-15T12:00:00Z',
      }
    );
  });

  it('normalizes valid Edge Function chat responses and rejects malformed payloads', () => {
    const normalized = normalizeChatResponse({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      remainingToday: 27,
      session: { id: 's1', title: 'Combos', updatedAt: '2026-12-20T18:00:00Z' },
      userMessage: {
        id: 'm1',
        role: 'user',
        content: 'Que combo armo?',
        createdAt: '2026-12-20T18:00:00Z',
      },
      assistantMessage: {
        id: 'm2',
        role: 'assistant',
        content: 'Prueba un combo familiar.',
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        createdAt: '2026-12-20T18:00:01Z',
      },
    });

    assert.equal(normalized.session.id, 's1');
    assert.equal(normalized.assistantMessage.content, 'Prueba un combo familiar.');
    assert.equal(normalized.remainingToday, 27);

    assert.throws(() => normalizeChatResponse(null), /INVALID_CHAT_RESPONSE/);
    assert.throws(() => normalizeChatResponse({ session: { id: 's1' } }), /INVALID_CHAT_RESPONSE/);
  });

  it('moves updated or newly created sessions to the top without duplicates', () => {
    const existing = [
      { id: 's1', title: 'Octubre', createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z' },
      { id: 's2', title: 'Noviembre', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' },
    ];

    const updated = upsertSessionInList(existing, {
      id: 's2',
      title: 'Noviembre',
      createdAt: null,
      updatedAt: '2026-12-20T00:00:00Z',
    });
    assert.deepEqual(
      updated.map((s) => s.id),
      ['s2', 's1']
    );
    assert.equal(updated[0].createdAt, '2026-11-01T00:00:00Z');

    const added = upsertSessionInList(updated, {
      id: 's3',
      title: 'Diciembre',
      updatedAt: '2026-12-21T00:00:00Z',
    });
    assert.deepEqual(
      added.map((s) => s.id),
      ['s3', 's2', 's1']
    );
  });
});
