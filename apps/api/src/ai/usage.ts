import type { Db } from '@the-pocket/db';
import type { AiUsage, RequestTokenBounds } from './provider.js';
import type { ProviderFailure } from './provider-errors.js';

/** USD per million tokens, Anthropic published Opus 5.5 US rates verified 2026-11-13. */
export const PRICES_PER_MILLION = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 } as const;
export const PRICED_MODEL = 'claude-opus-5-5';
const PRICING_VERSION = 'anthropic-opus-5.5-us-2026-11-13';
const MONTH_START = `date_trunc('month', now() AT TIME ZONE 'America/Los_Angeles') AT TIME ZONE 'America/Los_Angeles'`;

// Worst published cache-write rate on a 200k context plus the 32k maximum output allowance.
// The allowance is an application estimate. Provider fallback and billing terms can differ.
export const LIVE_RESERVATION_USD = (200_000 * PRICES_PER_MILLION.cacheWrite + 32_000 * PRICES_PER_MILLION.output) / 1_000_000;

export function estimateCostUsd(usage: AiUsage, provider: 'anthropic' | 'mock'): number {
  if (provider === 'mock') return 0;
  const p = PRICES_PER_MILLION;
  const cost = (usage.inputTokens * p.input + usage.outputTokens * p.output +
    usage.cacheReadTokens * p.cacheRead + usage.cacheWriteTokens * p.cacheWrite) / 1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export type AiTask = 'answer' | 'draft' | 'interview' | 'extract' | 'photo_review';
export type AiOutcome = 'ok' | 'refused' | 'error' | 'blocked_budget';
type Provider = 'anthropic' | 'mock';
const reservationsByUsage = new WeakMap<AiUsage, string>();

export function knownProviderCost(usage: AiUsage, model: string): number | null {
  const counts = [usage.inputTokens, usage.outputTokens, usage.cacheReadTokens, usage.cacheWriteTokens];
  return model === PRICED_MODEL && counts.every((count) => Number.isSafeInteger(count) && count >= 0) && counts.some((count) => count > 0)
    ? estimateCostUsd(usage, 'anthropic') : null;
}

export async function recordUsage(
  db: Db,
  e: { restaurantId: string; userId: string; task: AiTask; feature?: string; provider: Provider; model: string; usage: AiUsage; outcome: AiOutcome; reservationId?: string },
): Promise<number | null> {
  const free = e.provider === 'mock' || e.outcome === 'blocked_budget';
  const cost = free ? 0 : knownProviderCost(e.usage, e.model);
  await db.query(
    `INSERT INTO ai_usage_events (restaurant_id, user_id, task, provider, model, input_tokens, output_tokens,
      cache_read_tokens, cache_write_tokens, cost_usd, outcome, pricing_version, reservation_id, feature)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [e.restaurantId, e.userId, e.task, e.provider, e.model, e.usage.inputTokens, e.usage.outputTokens,
      e.usage.cacheReadTokens, e.usage.cacheWriteTokens, cost, e.outcome,
      e.provider === 'mock' ? 'practice' : free ? 'blocked' : cost === null ? 'unknown' : PRICING_VERSION,
      e.reservationId ?? reservationsByUsage.get(e.usage) ?? null, e.feature ?? e.task],
  );
  return cost;
}

export async function budgetLimit(db: Db, restaurantId: string, serverLimit: number): Promise<number> {
  const [row] = await db.query<{ budget: number }>('SELECT budget_usd::float8 AS budget FROM restaurant_ai_budgets WHERE restaurant_id=$1', [restaurantId]);
  return Math.min(serverLimit, row?.budget ?? serverLimit);
}

async function spending(db: Db, restaurantId: string, isolated = false) {
  const [row] = await db.query<{ known: number; held: number; uncertain: number }>(`
    SELECT (
      coalesce((SELECT sum(cost_usd) FROM ai_usage_events WHERE restaurant_id=$1 AND provider='anthropic' AND reservation_id IS NULL
        AND created_at >= ${MONTH_START}),0) +
      coalesce((SELECT sum(actual_usd) FROM ai_spend_reservations WHERE restaurant_id=$1 AND started_at >= ${MONTH_START}),0)
    )::float8 AS known,
    coalesce((SELECT sum(reserved_usd) FROM ai_spend_reservations WHERE restaurant_id=$1 AND actual_usd IS NULL
      AND ($2::boolean OR started_at >= ${MONTH_START} OR (finished_at IS NULL AND started_at > now() - interval '6 minutes'))),0)::float8 AS held,
    (SELECT count(*)::int FROM ai_spend_reservations WHERE restaurant_id=$1 AND ($2::boolean OR started_at >= ${MONTH_START})
      AND actual_usd IS NULL AND (finished_at IS NOT NULL OR started_at <= now() - interval '6 minutes')) AS uncertain`, [restaurantId, isolated]);
  return row!;
}

export async function monthToDateCostUsd(db: Db, restaurantId: string): Promise<number> {
  return (await spending(db, restaurantId)).known;
}

export async function reserveLiveCall(db: Db, restaurant: string, task: AiTask, ceiling: number,
  isolatedLimit?: number, bounds?: RequestTokenBounds) {
  const reservedUsd = bounds
    ? (bounds.input * PRICES_PER_MILLION.cacheWrite + bounds.output * PRICES_PER_MILLION.output) / 1_000_000
    : LIVE_RESERVATION_USD;
  return db.transaction(async (tx) => {
    await tx.query('SELECT id FROM restaurants WHERE id=$1 FOR UPDATE', [restaurant]);
    const limit = await budgetLimit(tx, restaurant, ceiling);
    const { known, held } = await spending(tx, restaurant, isolatedLimit !== undefined);
    if (Math.round((known + held + reservedUsd) * 1_000_000) > Math.floor(limit * 1_000_000)) return { reason: 'budget' as const };
    if (isolatedLimit !== undefined) {
      const [row] = await tx.query<{ n: number }>('SELECT count(*)::int AS n FROM evaluation_provider_calls WHERE restaurant_id=$1', [restaurant]);
      if (row!.n >= isolatedLimit) return { reason: 'evaluation_limit' as const };
      await tx.query('INSERT INTO evaluation_provider_calls (restaurant_id) VALUES ($1)', [restaurant]);
    }
    const [row] = await tx.query<{ id: string }>(`INSERT INTO ai_spend_reservations
      (restaurant_id,task,reserved_usd,input_token_bound,output_token_limit)
      VALUES ($1,$2,$3,$4,$5) RETURNING id`, [restaurant, task, reservedUsd, bounds?.input ?? null, bounds?.output ?? null]);
    return { id: row!.id };
  });
}

export async function settleLiveCall(db: Db, id: string, result?: unknown, failure?: ProviderFailure) {
  const output = result as { usage?: AiUsage; model?: string } | undefined;
  const cost = output?.usage && output.model ? knownProviderCost(output.usage, output.model) : null;
  await db.query(`UPDATE ai_spend_reservations SET actual_usd=$2, finished_at=now(), failure_reason=$3
    WHERE id=$1 AND finished_at IS NULL`, [id, cost, cost === null ? failure ?? 'usage_unavailable' : null]);
  if (output?.usage) reservationsByUsage.set(output.usage, id);
}

export async function usageSummary(db: Db, restaurantId: string, ceilingUsd: number, provider: Provider | 'disabled', isolated = false) {
  const [totals, budgetUsd, groups, history] = await Promise.all([
    spending(db, restaurantId, isolated),
    budgetLimit(db, restaurantId, ceilingUsd),
    db.query<{
      feature: string; provider: string; model: string; outcome: AiOutcome; pricingVersion: string;
      requests: number; unknown: number; cost: number | null; input: number; output: number; cacheRead: number; cacheWrite: number;
    }>(`SELECT coalesce(feature,task) AS feature, provider, model, outcome, pricing_version AS "pricingVersion",
      count(*)::int AS requests, count(*) FILTER (WHERE cost_usd IS NULL)::int AS unknown, sum(cost_usd)::float8 AS cost,
      sum(input_tokens)::float8 AS input, sum(output_tokens)::float8 AS output, sum(cache_read_tokens)::float8 AS "cacheRead",
      sum(cache_write_tokens)::float8 AS "cacheWrite"
      FROM ai_usage_events WHERE restaurant_id=$1 AND created_at >= ${MONTH_START}
      GROUP BY coalesce(feature,task), provider, model, outcome, pricing_version ORDER BY provider, feature, model, outcome`, [restaurantId]),
    db.query(`SELECT to_char(created_at AT TIME ZONE 'America/Los_Angeles','YYYY-MM') AS month,
      sum(cost_usd)::float8 AS "knownUsd", count(*) FILTER (WHERE cost_usd IS NULL)::int AS unknown
      FROM ai_usage_events WHERE restaurant_id=$1 AND provider='anthropic' AND outcome <> 'blocked_budget'
      AND created_at >= ${MONTH_START} - interval '12 months'
      GROUP BY month ORDER BY month DESC`, [restaurantId]),
  ]);
  return { provider, budgetUsd, ceilingUsd, liveReservationUsd: LIVE_RESERVATION_USD, monthToDateUsd: totals.known, heldUsd: totals.held, uncertainReservations: totals.uncertain,
    remainingUsd: Math.max(0, budgetUsd - totals.known - totals.held), timezone: 'America/Los_Angeles', groups, history,
    requestsThisMonth: groups.filter((group) => group.outcome === 'ok').reduce((sum, group) => sum + group.requests, 0) };
}

export async function unsettledReservationDiagnostics(db: Db, restaurantId: string) {
  return db.query(`SELECT id, task, reserved_usd::float8 AS "heldUsd",
    input_token_bound AS "inputTokenBound", output_token_limit AS "outputTokenLimit",
    started_at AS "startedAt", finished_at AS "finishedAt", failure_reason AS "failureReason"
    FROM ai_spend_reservations WHERE restaurant_id=$1 AND actual_usd IS NULL
    ORDER BY started_at DESC,id DESC LIMIT 30`, [restaurantId]);
}
