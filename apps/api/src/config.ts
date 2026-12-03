import { isIP } from 'node:net';
import { z } from 'zod';

export type AuthMode = 'supabase' | 'mock';

export interface Config {
  nodeEnv: string;
  port: number;
  webOrigin: string;
  authMode: AuthMode;
  trustProxy: string[];
  supabaseUrl?: string;
  /** Server-only. Needed for invitations. Never sent to the browser. */
  supabaseSecretKey?: string;
  /** Server-only. */
  databaseUrl?: string;
  /** Server-only. When absent, AI uses the mock in development/test and is disabled elsewhere. */
  anthropicApiKey?: string;
  aiMode: 'claude' | 'mock' | 'disabled';
  aiMonthlyBudgetUsd: number;
  livePhotoAdvice: boolean;
  liveFeedReview: boolean;
  liveReferenceImages: boolean;
  evaluationMaxCalls?: number;
}

const envSchema = z.object({
  NODE_ENV: z.string().optional(),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  AUTH_MODE: z.enum(['supabase', 'mock']).default('supabase'),
  TRUST_PROXY: z.string().trim().default(''),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  DATABASE_URL: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_ISOLATED_EVALUATION: z.enum(['true', 'false']).default('false'),
  AI_LIVE_REFERENCE_IMAGES: z.enum(['true', 'false']).default('false'),
  AI_EVALUATION_MAX_CALLS: z.coerce.number().int().min(1).max(100).default(5),
  AI_LIVE_FEED_REVIEW: z.enum(['true', 'false']).default('false'),
  AI_LIVE_PHOTO_ADVICE: z.enum(['true', 'false']).default('false'),
  AI_MONTHLY_BUDGET_USD: z.coerce.number().min(0).max(10_000).default(25),
});

/** Environments in which mock authentication may ever run. Anything else is treated as production. */
const MOCK_ALLOWED_ENVS = ['development', 'test'];

function isProxyAddress(entry: string): boolean {
  const [address = '', prefix, extra] = entry.split('/');
  if (extra !== undefined || !/^[\da-f:.]+$/i.test(address)) return false;
  const family = isIP(address);
  if (!family) return false;
  return prefix === undefined || (/^[1-9]\d{0,2}$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128));
}

/**
 * Parses and validates environment variables. Fails closed: mock authentication is refused unless
 * NODE_ENV is explicitly "development" or "test" (an unset NODE_ENV counts as production).
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid configuration: ${problems}`);
  }
  const e = parsed.data;
  const nodeEnv = e.NODE_ENV ?? 'production';
  const trustProxy = e.TRUST_PROXY && e.TRUST_PROXY !== '0' ? e.TRUST_PROXY.split(',').map(entry => entry.trim()) : [];

  if (e.AUTH_MODE === 'mock' && !MOCK_ALLOWED_ENVS.includes(nodeEnv)) {
    throw new Error(
      'Refusing to start: AUTH_MODE=mock is only allowed when NODE_ENV is "development" or "test".',
    );
  }
  if (trustProxy.length && (nodeEnv !== 'production' || e.AUTH_MODE !== 'supabase')) {
    throw new Error('Trusted proxies require hosted Supabase authentication in production mode.');
  }
  if (trustProxy.some(entry => !isProxyAddress(entry))) {
    throw new Error('TRUST_PROXY must contain explicit proxy IP addresses or CIDRs. Set it to 0 to disable proxy trust.');
  }
  if (e.AUTH_MODE === 'mock' && (e.SUPABASE_URL || e.SUPABASE_SECRET_KEY
    || (e.DATABASE_URL && e.DATABASE_URL !== 'postgresql://pocket_preview@127.0.0.1:55437/postgres'))) {
    throw new Error('Mock authentication may only use the dedicated loopback practice database without Supabase configuration.');
  }
  if (e.AUTH_MODE === 'supabase' && (env.INSTAGRAM_PRACTICE_KEY || env.POCKET_PREVIEW_MEDIA_DIR || env.POCKET_PREVIEW_PROXY)) {
    throw new Error('Practice configuration is unavailable with real authentication.');
  }
  if (e.AUTH_MODE === 'supabase') {
    const missing = (['SUPABASE_URL', 'DATABASE_URL'] as const).filter((k) => !e[k]);
    if (missing.length > 0) {
      throw new Error(`Invalid configuration: ${missing.join(', ')} required when AUTH_MODE=supabase.`);
    }
  }

  const anthropicApiKey = e.ANTHROPIC_API_KEY?.trim() || undefined;
  const evaluation = e.AI_ISOLATED_EVALUATION === 'true';
  if (evaluation && (!anthropicApiKey || nodeEnv !== 'development' || e.AUTH_MODE !== 'mock'
    || e.DATABASE_URL !== 'postgresql://pocket_preview@127.0.0.1:55437/postgres'
    || e.WEB_ORIGIN !== 'http://127.0.0.1:5173' || e.SUPABASE_URL || e.SUPABASE_SECRET_KEY
    || e.AI_MONTHLY_BUDGET_USD <= 0 || e.AI_MONTHLY_BUDGET_USD > 10)) {
    throw new Error('Live evaluation requires the isolated development launcher, an authorized key, and an estimated monthly budget above zero and at most $10.');
  }
  if (!MOCK_ALLOWED_ENVS.includes(nodeEnv) && e.AI_MONTHLY_BUDGET_USD > 100) {
    throw new Error('Hosted AI monthly allowance exceeds the $100 V1 maximum.');
  }
  const aiMode = anthropicApiKey && (e.AUTH_MODE !== 'mock' || evaluation) ? 'claude' : MOCK_ALLOWED_ENVS.includes(nodeEnv) ? 'mock' : 'disabled';

  return {
    nodeEnv,
    port: e.API_PORT,
    webOrigin: e.WEB_ORIGIN,
    authMode: e.AUTH_MODE,
    trustProxy,
    supabaseUrl: e.SUPABASE_URL,
    supabaseSecretKey: e.SUPABASE_SECRET_KEY,
    databaseUrl: e.DATABASE_URL,
    anthropicApiKey,
    aiMode,
    livePhotoAdvice: e.AI_LIVE_PHOTO_ADVICE === 'true' && aiMode === 'claude',
    liveFeedReview: e.AI_LIVE_FEED_REVIEW === 'true' && aiMode === 'claude',
    liveReferenceImages: e.AI_LIVE_REFERENCE_IMAGES === 'true' && (e.AI_LIVE_PHOTO_ADVICE === 'true' || e.AI_LIVE_FEED_REVIEW === 'true') && aiMode === 'claude',
    evaluationMaxCalls: evaluation ? e.AI_EVALUATION_MAX_CALLS : undefined,
    aiMonthlyBudgetUsd: e.AI_MONTHLY_BUDGET_USD,
  };
}
