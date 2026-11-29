import { z } from 'zod';

export const advisorDocumentSchema = z.object({
  name: z.string().trim().min(5).max(100).regex(/^[^/\\<>\p{Cc}]+\.(txt|csv)$/iu),
  content: z.string().trim().min(1).max(8000).refine((value) => !/[\p{Cc}\ufffd]/u.test(value.replace(/[\t\r\n]/g, ''))),
});
export type AdvisorDocument = z.infer<typeof advisorDocumentSchema>;

export const askSchema = z.object({
  question: z.string().trim().min(3, 'Please write a question').max(2000),
  conversationId: z.string().uuid().optional(),
  feedEvaluationId: z.uuid().optional(),
  documents: z.array(advisorDocumentSchema).max(3).optional(),
  documentIds: z.array(z.uuid()).max(3).refine((ids) => new Set(ids).size === ids.length).optional(),
  photoIds: z.array(z.uuid()).min(1).max(3).refine((ids) => new Set(ids).size === ids.length).optional(),
  photoPrivacyConfirmed: z.literal(true).optional(),
  documentPrivacyConfirmed: z.literal(true).optional(),
  mode: z.enum(['brand_consistency', 'strategy']).optional(),
  performanceWindow: z.object({ from: z.iso.date(), through: z.iso.date() }).optional(),
}).refine((request) => ((request.documents?.length ?? 0) + (request.documentIds?.length ?? 0) <= 3)
  && ((!request.documents?.length && !request.documentIds?.length) || request.documentPrivacyConfirmed === true), {
  message: 'Confirm that you are allowed to use these documents and they contain no private guest or employee information.',
}).refine(({ photoIds, photoPrivacyConfirmed }) => !photoIds || photoPrivacyConfirmed === true, {
  message: 'Confirm that the photographs are appropriate to use.',
});
export type AskRequest = z.infer<typeof askSchema>;

export interface SourceRef {
  versionId: string;
  title: string;
  kind: string;
  /** Short quotes the answer relied on, when the model cited them. */
  quotes: string[];
}

export interface AskResponse {
  conversationId: string;
  answer: string;
  sources: SourceRef[];
  /** Everything the assistant was given for this question (brand core first, then relevant sections). */
  consulted: { title: string; kind: string; core: boolean }[];
  refused: boolean;
  provider: 'anthropic' | 'mock';
}

export const AUDIENCES = ['locals', 'tourists', 'both'] as const;
export const CHANNELS = ['instagram', 'facebook', 'email', 'google_business', 'website'] as const;

export const AUDIENCE_LABELS: Record<(typeof AUDIENCES)[number], string> = {
  locals: 'Locals and repeat guests (reasons to return)',
  tourists: 'Tourists and visitors (reasons to choose The Pocket)',
  both: 'Both audiences',
};

export const CHANNEL_LABELS: Record<(typeof CHANNELS)[number], string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  email: 'Email to opted-in guests',
  google_business: 'Google Business Profile post',
  website: 'Website text',
};

export const draftRequestSchema = z.object({
  audience: z.enum(AUDIENCES),
  channel: z.enum(CHANNELS),
  goal: z.string().trim().min(3).max(300),
  topic: z.string().trim().min(3).max(1000),
});
export type DraftRequest = z.infer<typeof draftRequestSchema>;

export interface DraftOption {
  caption: string;
  angle: string;
  whyItFits: string;
  /** Empty when the idea is fresh; otherwise which recent post it resembles. */
  repeatNote: string;
  sources: { versionId: string; title: string; kind: string }[];
}

export interface DraftResponse {
  options: DraftOption[];
  whatToConfirm: string[];
  risks: string[];
  suggestedTiming: string;
  howToMeasure: string[];
  photoTips: string[];
  /** Problems the server found in the AI output (e.g. references to unknown documents). */
  warnings: string[];
  consulted: { title: string; kind: string; core: boolean }[];
  refused: boolean;
  provider: 'anthropic' | 'mock';
}

export interface AssistantStatus {
  available: boolean;
  photoAdviceAvailable?: boolean;
  provider: 'anthropic' | 'mock' | 'disabled';
}

export const documentFormatSchema = z.enum(['pdf', 'docx', 'xlsx', 'txt', 'csv']);
export type DocumentFormat = z.infer<typeof documentFormatSchema>;
export interface DocumentBlock {
  location: string;
  text: string;
}
export interface DocumentAttachment {
  id: string;
  name: string | null;
  format: DocumentFormat | null;
  sizeBytes: number | null;
  createdAt: string;
  expiresAt: string;
  state: 'active' | 'removed' | 'deleted' | 'expired';
}
