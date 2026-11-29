import { z } from 'zod';
import type { CHANNELS } from './assistant.js';
import { planningDay, type PlanningEntry } from './planning.js';
import type { PostStatus } from './content.js';
import type { HospitalityOccasion, MarketingOccasion } from './occasions.js';

export interface NotificationView {
  id: string;
  kind: 'post_due' | 'post_overdue' | 'post_not_submitted' | 'approval_waiting' | 'fact_expiring' | 'fact_expired' | 'planning_event' | 'manual_reminder';
  title: string;
  body: string;
  /** In-app path. */
  link: string;
  createdAt: string;
  read: boolean;
}

export interface NotificationsResponse {
  notifications: NotificationView[];
  unread: number;
}

export const calendarQuerySchema = z
  .object({ from: planningDay, to: planningDay })
  .refine((q) => q.from <= q.to, 'from must be before to')
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 <= 92, 'At most about three months at a time');

export interface CalendarPost {
  itemId: string;
  title: string;
  status: PostStatus;
  channel: (typeof CHANNELS)[number];
  scheduledFor: string;
}

export interface CalendarFact {
  itemId: string;
  title: string;
  expiresAt: string;
}

export interface CalendarResponse {
  occasions?: MarketingOccasion[];
  hospitalityOccasions?: HospitalityOccasion[];
  posts: CalendarPost[];
  facts: CalendarFact[];
  entries: PlanningEntry[];
  automatic: Pick<NotificationView, "id" | "title" | "link" | "createdAt" | "read">[];
  /** Posts without a date, so nothing is forgotten. */
  unscheduled: { itemId: string; title: string; status: PostStatus }[];
}
