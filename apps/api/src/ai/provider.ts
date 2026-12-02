import type { ProviderDiagnostics } from './provider-errors.js';
import type { z } from 'zod';

/** A piece of approved knowledge handed to the model. `key` (D1, D2, ...) is what the model sees. */
export interface AiDocument {
  key: string;
  title: string;
  itemTitle?: string;
  itemId?: string;
  text: string;
  /** The knowledge version this came from; used to turn citations back into sources. */
  versionId: string;
  kind: string;
  /** True for brand-core documents (sent first and cached). */
  core: boolean;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export type Effort = 'low' | 'medium' | 'high';

export interface AnswerRequest {
  system: string;
  documents: AiDocument[];
  question: string;
  images?: StructuredRequest<unknown>['images'];
  /** Original staff question for practice display. */
  displayQuestion?: string;
  /** Supplemental evidence supplied separately from the latest employee request. */
  supportingContext?: string;
  /** Optional private working context, dropped before current evidence at the provider limit. */
  personalContext?: string;
  /** Selected earlier and recent turns, oldest first, as plain text. */
  history: { question: string; answer: string }[];
  /** Optional isolated evaluation allowance for a complex Advisor answer. */
  evaluationMaxTokens?: 2400 | 3600 | 5200;
  productionMaxTokens?: 6500;
  effort: Effort;
}

export interface AnswerResult {
  text: string;
  /** Keys of the documents the answer cited, with the quoted text. */
  citations: { documentKey: string; citedText: string }[];
  usage: AiUsage;
  model: string;
  refused: boolean;
  truncated?: boolean;
  personalContextIncluded?: boolean;
  diagnostics?: ProviderDiagnostics;
}

export interface StructuredRequest<T> {
  system: string;
  documents: AiDocument[];
  prompt: string;
  images?: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; bytes: Uint8Array }[];
  schema: z.ZodType<T>;
  /** Compact wire contract with local conversion into the validated application result. */
  transport?: { schema: z.ZodType; parse: (value: unknown) => T | null };
  effort: Effort;
  /** Output limit including thinking. Default 8000; long jobs ask for more. */
  maxTokens?: number;
  /** Inspect the provider stop reason before parsing and retain usage for invalid output. */
  inspectStructuredResponse?: boolean;
  /** Used only by the mock provider (tests and local development without an API key). */
  mock: () => T;
}

export interface StructuredResult<T> {
  data: T | null;
  usage: AiUsage;
  model: string;
  refused: boolean;
  /** The answer hit the output limit and was cut off (data is null). */
  truncated?: boolean;
  diagnostics?: ProviderDiagnostics;
}

export interface RequestTokenBounds {
  input: number;
  output: number;
}

/**
 * The application's only door to an AI model. Implementations never receive tools that can approve,
 * post, invite, change permissions or spend money: they only read documents and return text.
 */
export interface AiProvider {
  readonly name: 'anthropic' | 'mock';
  /** The isolated adapter can authorize the fully prepared request immediately before dispatch. */
  withDispatchAuthorization?(authorize: (bounds: RequestTokenBounds) => Promise<void>): AiProvider;
  answer(req: AnswerRequest): Promise<AnswerResult>;
  structured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>>;
}

const ZERO: AiUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

/** Deterministic stand-in: clearly labelled, makes no network calls, cites the first document if any. */
export function createMockAiProvider(): AiProvider {
  return {
    name: 'mock',
    async answer(req) {
      const message = req.displayQuestion ?? req.question;
      const greeting = /^(?:hi|hello|hey)[!.?,]*$/i.test(message);
      const acknowledgment = /^(?:ok(?:ay)?|thanks|thank you|no)[!.?,]*$/i.test(message);
      const first = greeting || acknowledgment ? undefined : req.documents[0];
      const staffUpdate = /^(?:just so you know,?\s*)?(?:we(?:'re| are) going to focus|our marketing priority is|management wants to focus)\b/i.test(message)
        && req.system.includes('<knowledge-proposals>');
      const preview = staffUpdate ? '\n\nWould you like to save a proposed marketing update for management to review?\n<knowledge-proposals>'
        + JSON.stringify([{ title: 'Marketing priority update', kind: 'strategy', body: message.slice(0, 4500) }]) + '</knowledge-proposals>' : '';
      return {
        text: greeting ? 'Hi! How can I help?' : acknowledgment ? 'Got it.' : `[MOCK ANSWER - no AI was called] You asked: "${message.slice(0, 200)}". ${
          first ? `The most relevant approved source is "${first.title}".` : 'No approved knowledge matched this question yet.'
        }${req.personalContext ? ' The earlier discussion may help with this practice request. [[H1]]' : ''}${preview}`,
        personalContextIncluded: Boolean(req.personalContext),
        citations: first ? [{ documentKey: first.key, citedText: first.text.slice(0, 160) }] : [],
        usage: { ...ZERO, inputTokens: Math.ceil((req.question.length + (req.personalContext?.length ?? 0) + req.documents.reduce((n, d) => n + d.text.length, 0)) / 4), outputTokens: 40 },
        model: 'mock',
        refused: false,
      };
    },
    async structured(req) {
      return { data: req.schema.parse(req.mock()), usage: { ...ZERO, outputTokens: 80 }, model: 'mock', refused: false };
    },
  };
}
