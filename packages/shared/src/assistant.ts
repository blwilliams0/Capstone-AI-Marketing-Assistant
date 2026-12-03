import { z } from 'zod';
import { createKnowledgeSchema, knowledgeKindSchema } from './knowledge.js';

export const advisorDocumentSchema = z.object({
  name: z.string().trim().min(5).max(100).regex(/^[^/\\<>\p{Cc}]+\.(txt|csv)$/iu),
  content: z.string().trim().min(1).max(8000).refine((value) => !/[\p{Cc}\ufffd]/u.test(value.replace(/[\t\r\n]/g, ''))),
});
export type AdvisorDocument = z.infer<typeof advisorDocumentSchema>;

export const ADVISOR_MESSAGE_MAX = 20_000;
export const ADVISOR_COUNTER_START = 18_000;
const unsupportedMessageCharacters = /[^\P{Cc}\t\r\n]/u;

export function advisorMessageIssue(text: string, hasAttachments: boolean): string | undefined {
  if (text.length > ADVISOR_MESSAGE_MAX) return 'Keep your message to 20,000 characters or fewer.';
  if (unsupportedMessageCharacters.test(text)) return 'Remove unsupported control characters from the message.';
  if (!text.trim() && !hasAttachments) return 'Write a message or attach a file.';
}

export function advisorAttachmentLabel(hasDocuments: boolean, hasPhotos: boolean): string {
  return hasDocuments && hasPhotos ? 'Documents and photos attached'
    : hasPhotos ? 'Photos attached' : 'Documents attached';
}

// The remembered confirmation applies only to ordinary, privately staged Advisor documents.
export const ROUTINE_DOCUMENT_POLICY = 'advisor-private-documents-v1';
export const routineConsentSchema = z.object({ enabled: z.boolean(), policyVersion: z.literal(ROUTINE_DOCUMENT_POLICY) }).strict();
export type RoutineConsent = { enabled: boolean; policyVersion: typeof ROUTINE_DOCUMENT_POLICY; confirmedAt: string | null };

export const askSchema = z.object({
  question: z.string().default(''),
  conversationId: z.string().uuid().optional(),
  dismissedProposalIds: z.array(z.uuid()).max(12).optional(),
  feedEvaluationId: z.uuid().optional(),
  documents: z.array(advisorDocumentSchema).max(3).optional(),
  documentIds: z.array(z.uuid()).max(3).refine((ids) => new Set(ids).size === ids.length).optional(),
  photoIds: z.array(z.uuid()).min(1).max(3).refine((ids) => new Set(ids).size === ids.length).optional(),
  photoPrivacyConfirmed: z.literal(true).optional(),
  documentPrivacyConfirmed: z.literal(true).optional(),
  routineDocumentPolicy: z.literal(ROUTINE_DOCUMENT_POLICY).optional(),
  mode: z.enum(['brand_consistency', 'strategy']).optional(),
  performanceWindow: z.object({ from: z.iso.date(), through: z.iso.date() }).optional(),
}).superRefine((request, ctx) => {
  const issue = advisorMessageIssue(request.question, Boolean(request.documents?.length || request.documentIds?.length || request.photoIds?.length));
  if (issue) ctx.addIssue({ code: 'custom', path: ['question'], message: issue });
}).refine((request) => ((request.documents?.length ?? 0) + (request.documentIds?.length ?? 0) <= 3)
  && ((!request.documents?.length && !request.documentIds?.length) || request.documentPrivacyConfirmed === true || (request.routineDocumentPolicy && request.documentIds?.length && !request.documents?.length && !request.mode && !request.feedEvaluationId)), {
  message: 'Confirm that you are allowed to use these documents and they contain no private guest or employee information.',
}).refine(({ photoIds, photoPrivacyConfirmed }) => !photoIds || photoPrivacyConfirmed === true, {
  message: 'Confirm that the photographs are appropriate to use.',
}).transform((request) => ({ ...request, question: request.question.trim() }));
export type AskRequest = z.infer<typeof askSchema>;

export interface SourceRef {
  versionId: string;
  itemId?: string;
  title: string;
  kind: string;
  /** Short quotes the answer relied on, when the model cited them. */
  quotes: string[];
}

export interface ConsultedKnowledge {
  title: string;
  kind: string;
  core: boolean;
  versionId?: string;
  itemId?: string;
}

const evidenceLocator = z.object({ location: z.string().trim().min(1).max(120), quote: z.string().trim().min(5).max(280) }).strict();
export const knowledgeSuggestionSchema = z.object({
  title: z.string().trim().min(1).max(200), kind: knowledgeKindSchema, body: z.string().trim().min(1).max(4500),
  evidence: evidenceLocator.extend({ attachment: z.number().int().min(1).max(6) }).optional(),
}).strict();
export type AdvisorKnowledgeSuggestion = Omit<z.infer<typeof knowledgeSuggestionSchema>, 'evidence'> & {
  submissionId: string;
  savedItemId?: string;
  evidence?: z.infer<typeof evidenceLocator> & { documentId: string; name: string };
};

export const saveAdvisorKnowledgeSchema = createKnowledgeSchema.extend({
  submissionId: z.uuid(), confirmShare: z.literal(true),
  conversationId: z.uuid().optional(),
  target: z.object({ itemId: z.uuid(), approvedVersionId: z.uuid().nullable() }).strict().optional(),
  evidence: evidenceLocator.extend({ documentId: z.uuid() }).strict().optional(),
}).strict();
export type SaveAdvisorKnowledge = z.infer<typeof saveAdvisorKnowledgeSchema>;

export interface PerformanceEvidence {
  metric: string;
  from: string;
  through: string;
  unit: string;
  coverage: string;
  source: string;
  evidenceOwner: string;
  verification: 'verified';
}

export interface AskResponse {
  conversationId: string;
  messageId: string;
  answer: string;
  sources: SourceRef[];
  knowledgeSuggestions?: AdvisorKnowledgeSuggestion[];
  personalReferences?: string[];
  performanceEvidence?: PerformanceEvidence[];
  /** Everything the assistant was given for this question (brand core first, then relevant sections). */
  consulted: ConsultedKnowledge[];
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

export type AiCapabilityState = 'available' | 'simulated' | 'disabled' | 'unavailable' | 'paused';

export interface AiReadiness {
  writing: AiCapabilityState;
  photos: AiCapabilityState;
  feed: AiCapabilityState;
  externalReferences: AiCapabilityState;
}

export const aiCapabilityUsable = (state?: AiCapabilityState) => state === 'available' || state === 'simulated';

export interface AssistantStatus {
  available: boolean;
  photoAdviceAvailable?: boolean;
  photoAdviceState: AiCapabilityState;
  writingState: AiCapabilityState;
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
