import { z } from 'zod';
import { AUDIENCES, CHANNELS } from './assistant.js';

export const METRICS = {
  first_reservations: ['First-time reservations', 'count'],
  repeat_reservations: ['Repeat reservations', 'count'],
  total_reservations: ['Total reservations', 'count'],
  reservation_clicks: ['Reservation-link clicks', 'count'],
  inn_referrals: ['Inn referrals', 'count'],
  hotel_referrals: ['Hotel and concierge referrals', 'count'],
  other_referrals: ['Other referrals', 'count'],
  event_inquiries: ['Qualified private-event inquiries', 'count'],
  event_bookings: ['Confirmed private-event bookings', 'count'],
  event_revenue: ['Private-event revenue', 'usd'],
  marketing_hours: ['Staff marketing hours', 'hours'],
  marketing_spend: ['Marketing expenditure', 'usd'],
  preparation_hours: ['Content preparation hours', 'hours'],
  engagement: ['Channel interactions', 'count'],
} as const;
export const KPI_SOURCES = ['reservation_summary', 'referral_log', 'event_summary', 'work_log', 'finance_summary', 'channel_summary'] as const;
export const KPI_OWNERS = ['management', 'marketing', 'hospitality', 'events', 'finance'] as const;
export const KPI_COVERAGE = ['complete', 'partial', 'unknown'] as const;
export const reportingWindow = z.object({ from: z.iso.date(), through: z.iso.date() }).refine(({ from, through }) => {
  const days = (Date.parse(through) - Date.parse(from)) / 86_400_000;
  return days >= 0 && days < 366 && from >= '1900-01-01' && through <= '2099-12-31';
}, 'Select an inclusive reporting window of up to 366 days.');
export type ReportingWindow = z.infer<typeof reportingWindow>;

const evidence = z.object({
  value: z.number().min(0).max(1_000_000_000).nullable(),
  collectedOn: z.iso.date(),
  source: z.enum(KPI_SOURCES),
  evidenceOwner: z.enum(KPI_OWNERS),
  coverage: z.enum(KPI_COVERAGE),
  notes: z.string().trim().max(300).regex(/^[^@\p{Cc}]*$/u).refine((value) => !/\d[\d(). +\-]{7,}\d/.test(value)).default(''),
});
const identity = z.object({
  metric: z.enum(Object.keys(METRICS) as (keyof typeof METRICS)[]),
  kind: z.enum(['actual', 'target']),
  from: z.iso.date(),
  through: z.iso.date(),
  channel: z.enum([...CHANNELS, 'all']),
  audience: z.enum([...AUDIENCES, 'all']),
});
export const kpiCreate = identity.merge(evidence).strict().refine((value) => reportingWindow.safeParse(value).success);
export const kpiCorrect = evidence.extend({ revision: z.number().int().positive() }).strict();
export const kpiDecision = z.object({ revision: z.number().int().positive(), decision: z.enum(['verified', 'rejected']) }).strict();
export type KpiRecord = z.infer<typeof identity> & z.infer<typeof evidence> & {
  id: string; revision: number; verification: 'pending' | 'verified' | 'rejected'; recordedAt: string; decidedAt: string | null;
};
