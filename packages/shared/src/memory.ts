import { z } from 'zod';

export const advisorPreferenceSchema = z.object({
  enabled: z.boolean(),
  detail: z.enum(['standard', 'brief', 'detailed']),
  workflow: z.enum(['none', 'brainstorm', 'writing', 'photography']),
  style: z.enum(['none', 'direct', 'collaborative']).default('none'),
  photography: z.enum(['none', 'natural', 'warm', 'neutral']).default('none'),
  format: z.enum(['none', 'bullets', 'prose', 'checklist']).default('none'),
  approach: z.enum(['none', 'storytelling', 'local_retention', 'visitor_discovery']).default('none'),
}).strict();
export type AdvisorPreference = z.infer<typeof advisorPreferenceSchema>;
export const defaultAdvisorPreference: AdvisorPreference = advisorPreferenceSchema.parse({ enabled: false, detail: 'standard', workflow: 'none' });

export const advisorFeedbackSchema = z.object({
  conversationId: z.uuid().optional(),
  reviewId: z.uuid().optional(),
  rating: z.enum(['helpful', 'unhelpful', 'on_brand', 'off_brand', 'correction']),
  note: z.string().trim().max(1000).optional(),
}).refine((value) => Boolean(value.conversationId) !== Boolean(value.reviewId));
