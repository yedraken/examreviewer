export type RouteName = 'vision' | 'tutorFast' | 'tutorDeep';

export interface AiRoute {
  baseURL: string;
  apiKey: string;
  model: string;
  extraBody?: Record<string, unknown>;
}

function parseExtra(raw: string | undefined): Record<string, unknown> | undefined {
  if (!raw?.trim()) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('TUTOR_DEEP_EXTRA_BODY must be valid JSON');
  }
}

/** Read lazily so a missing key only fails the feature that needs it. */
export function getRoute(name: RouteName): AiRoute {
  const e = process.env;
  const routes: Record<RouteName, AiRoute> = {
    vision: {
      baseURL: e.VISION_BASE_URL ?? 'https://openrouter.ai/api/v1',
      apiKey: e.VISION_API_KEY ?? '',
      model: e.VISION_MODEL ?? '',
    },
    tutorFast: {
      baseURL: e.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com',
      apiKey: e.DEEPSEEK_API_KEY ?? '',
      model: e.TUTOR_FAST_MODEL ?? 'deepseek-v4-flash',
    },
    tutorDeep: {
      baseURL: e.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com',
      apiKey: e.DEEPSEEK_API_KEY ?? '',
      model: e.TUTOR_DEEP_MODEL ?? 'deepseek-v4-pro',
      extraBody: parseExtra(e.TUTOR_DEEP_EXTRA_BODY),
    },
  };
  const r = routes[name];
  if (!r.apiKey) throw new Error(`Missing API key for "${name}" — set it in .env.local`);
  if (!r.model) throw new Error(`Missing model name for "${name}" — set it in .env.local`);
  return r;
}
