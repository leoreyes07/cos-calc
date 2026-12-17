const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

function getAllowedOrigins(): Set<string> {
  const configured = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
}

export interface CorsEvaluation {
  allowed: boolean;
  headers: Record<string, string>;
}

export function evaluateCors(req: Request): CorsEvaluation {
  const origin = (req.headers.get('Origin') ?? '').trim();
  if (!origin) {
    return {
      allowed: true,
      headers: { Vary: 'Origin' },
    };
  }

  const allowedOrigins = getAllowedOrigins();
  if (!allowedOrigins.has(origin)) {
    return {
      allowed: false,
      headers: { Vary: 'Origin' },
    };
  }

  return {
    allowed: true,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      Vary: 'Origin',
    },
  };
}
