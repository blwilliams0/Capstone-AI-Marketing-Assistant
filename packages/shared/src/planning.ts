import { z } from 'zod';

export const planningCategories = ['Marketing', 'Photography', 'Restaurant', 'Meeting', 'Other'] as const;
export const planningKind = z.enum(['event', 'reminder']);
export const planningDay = z.iso.date().refine((date) => date >= '1900-01-01' && date <= '2199-12-31');
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const recurrence = z.enum(['none', 'daily', 'weekly', 'monthly']);

export const planningInput = z.object({
  kind: planningKind,
  title: z.string().trim().min(1).max(160),
  notes: z.string().trim().max(3000).default(''),
  category: z.enum(planningCategories).default('Other'),
  day: planningDay,
  time: clock.nullable(),
  endDay: planningDay.nullable().default(null),
  endTime: clock.nullable().default(null),
  location: z.string().trim().max(200).default(''),
  visibility: z.enum(['personal', 'team', 'assigned']).default('personal'),
  assigneeId: z.guid().nullable().default(null),
  postId: z.guid().nullable().default(null),
  eventId: z.uuid().nullable().default(null),
  notifyMinutes: z.number().int().min(0).max(10080).nullable().default(null),
  recurrence: recurrence.default('none'),
  repeatUntil: planningDay.nullable().default(null),
}).superRefine((input, ctx) => {
  const { kind, day, time, endDay, endTime, visibility, assigneeId, eventId, repeatUntil } = input;
  if ((visibility === 'assigned') !== Boolean(assigneeId)) ctx.addIssue({ code: 'custom', message: 'Choose an employee for an individual assignment.' });
  if (kind === 'event' && (input.recurrence !== 'none' || eventId || repeatUntil)) ctx.addIssue({ code: 'custom', message: 'Recurrence and related events are available for reminders.' });
  if (kind === 'reminder' && (endDay || endTime || input.location)) ctx.addIssue({ code: 'custom', message: 'Reminders have one due date and time.' });
  if ((!time && endTime) || (endDay && endDay < day) || (time && endTime && (endDay ?? day) === day && endTime <= time)) {
    ctx.addIssue({ code: 'custom', message: 'End must follow the start.' });
  }
  if (repeatUntil && (input.recurrence === 'none' || repeatUntil < day)) ctx.addIssue({ code: 'custom', message: 'Choose a recurrence end date on or after the due date.' });
});

export const planningAction = z.object({
  action: z.enum(['complete', 'snooze', 'cancel', 'delete']),
  revision: z.number().int().positive(),
});
export const notificationPreferences = z.object({
  inApp: z.boolean(), email: z.boolean(), events: z.boolean(), reminders: z.boolean(), automatic: z.boolean(),
});
export type NotificationPreferences = z.infer<typeof notificationPreferences>;
export const defaultNotificationPreferences: NotificationPreferences = {
  inApp: true, email: false, events: true, reminders: true, automatic: true,
};

export type PlanningInput = z.output<typeof planningInput>;
export type PlanningEntry = PlanningInput & {
  id: string;
  revision: number;
  status: 'open' | 'complete' | 'cancelled';
  editable: boolean;
  actionable: boolean;
  dueAt: string;
  snoozedUntil: string | null;
};

export const PACIFIC = 'America/Los_Angeles';
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: PACIFIC, year: 'numeric', month: '2-digit', day: '2-digit' });
const localClock = new Intl.DateTimeFormat('en-US', { timeZone: PACIFIC, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const pacificDay = (value: Date) => localDay.format(value);
export const pacificClock = (value: Date) => localClock.format(value);

/** Resolve a restaurant wall time. Repeated times use the later instant. Gaps are rejected. */
export function pacificInstant(day: string, time: string): Date | undefined {
  const reference = Date.parse(`${day}T${time}:00Z`);
  for (const hours of [8, 7]) {
    const candidate = new Date(reference + hours * 3_600_000);
    if (Number.isFinite(candidate.getTime()) && pacificDay(candidate) === day && pacificClock(candidate) === time) return candidate;
  }
}

export function nextPlanningDay(day: string, repeat: PlanningInput['recurrence'], anchor: number): string | undefined {
  if (repeat === 'none') return;
  const date = new Date(`${day}T00:00:00Z`);
  if (repeat === 'monthly') {
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + 1);
    const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
    date.setUTCDate(Math.min(anchor, end.getUTCDate()));
  } else {
    date.setUTCDate(date.getUTCDate() + (repeat === 'weekly' ? 7 : 1));
  }
  const next = date.toISOString().slice(0, 10);
  return planningDay.safeParse(next).success ? next : undefined;
}
