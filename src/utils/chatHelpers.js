export const MAX_CHAT_MESSAGE_LENGTH = 1000;
export const MAX_CHAT_TITLE_LENGTH = 120;

export function validateChatMessage(raw) {
  const text = typeof raw === 'string' ? raw.replace(/\u0000/g, '').trim() : '';

  if (!text) {
    return { valid: false, error: 'empty', cleaned: '' };
  }

  if (text.length > MAX_CHAT_MESSAGE_LENGTH) {
    return { valid: false, error: 'too_long', cleaned: text };
  }

  return { valid: true, error: null, cleaned: text };
}

export function mapChatSessionFromDb(row) {
  if (!row || typeof row !== 'object') return null;

  return {
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapChatMessageFromDb(row) {
  if (!row || typeof row !== 'object') return null;

  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role,
    content: row.content,
    provider: row.provider ?? null,
    model: row.model ?? null,
    createdAt: row.created_at,
  };
}

export function normalizeChatResponse(data) {
  if (
    !data ||
    typeof data !== 'object' ||
    !data.session ||
    typeof data.session.id !== 'string' ||
    !data.userMessage ||
    typeof data.userMessage.id !== 'string' ||
    typeof data.userMessage.content !== 'string' ||
    !data.assistantMessage ||
    typeof data.assistantMessage.id !== 'string' ||
    typeof data.assistantMessage.content !== 'string'
  ) {
    throw new Error('INVALID_CHAT_RESPONSE');
  }

  const provider = typeof data.provider === 'string' ? data.provider : null;
  const model = typeof data.model === 'string' ? data.model : null;

  return {
    provider,
    model,
    remainingToday: typeof data.remainingToday === 'number' ? data.remainingToday : null,
    session: {
      id: data.session.id,
      title: typeof data.session.title === 'string' ? data.session.title : '',
      createdAt: data.session.createdAt ?? null,
      updatedAt: data.session.updatedAt ?? null,
    },
    userMessage: {
      id: data.userMessage.id,
      sessionId: data.session.id,
      role: 'user',
      content: data.userMessage.content,
      provider: data.userMessage.provider ?? null,
      model: data.userMessage.model ?? null,
      createdAt: data.userMessage.createdAt ?? null,
    },
    assistantMessage: {
      id: data.assistantMessage.id,
      sessionId: data.session.id,
      role: 'assistant',
      content: data.assistantMessage.content,
      provider: data.assistantMessage.provider ?? provider,
      model: data.assistantMessage.model ?? model,
      createdAt: data.assistantMessage.createdAt ?? null,
    },
  };
}

export function upsertSessionInList(sessions, nextSession) {
  const list = Array.isArray(sessions) ? sessions : [];
  if (!nextSession || typeof nextSession.id !== 'string') return list;

  const existing = list.find((s) => s.id === nextSession.id);
  const merged = {
    ...existing,
    ...nextSession,
    createdAt: nextSession.createdAt ?? existing?.createdAt ?? nextSession.updatedAt ?? null,
  };

  return [merged, ...list.filter((s) => s.id !== nextSession.id)];
}
