import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { AiDocument, AiProvider, AiUsage, AnswerRequest, RequestTokenBounds, StructuredRequest } from './provider.js';

import sharp from 'sharp';
import { PRICED_MODEL } from './usage.js';
import { ProviderInputError, providerDispatch, schemaComplexity, type ProviderDiagnostics } from './provider-errors.js';

export const CLAUDE_MODEL = PRICED_MODEL;
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const INPUT_HEADROOM = 4096;

/** The subset of the SDK client this provider uses, so tests can pass a fake (no network). */
export interface ClaudeClient {
  beta: {
    messages: {
      create: Anthropic['beta']['messages']['create'];
      parse: Anthropic['beta']['messages']['parse'];
    };
  };
}

type DocBlock = Anthropic.Beta.Messages.BetaRequestDocumentBlock;
type ContentBlock = Anthropic.Beta.Messages.BetaContentBlockParam;

/**
 * Documents go first in the user turn: brand core (stable, cached), then question-specific sections.
 * Retrieved text is wrapped as documents, which the system prompt tells the model to treat as data.
 */
export function toDocumentBlocks(documents: AiDocument[], citations: boolean): DocBlock[] {
  const lastCore = documents.map((d) => d.core).lastIndexOf(true);
  return documents.map((d, i) => ({
    type: 'document',
    source: { type: 'text', media_type: 'text/plain', data: d.text },
    title: `[${d.key}] ${d.title}`,
    context: `Knowledge class: ${d.kind}. Approved by The Pocket's management.`,
    ...(citations ? { citations: { enabled: true } } : {}),
    ...(i === lastCore ? { cache_control: { type: 'ephemeral' as const } } : {}),
  }));
}

function usageOf(u: Anthropic.Beta.Messages.BetaUsage | undefined): AiUsage {
  return {
    inputTokens: u?.input_tokens ?? 0,
    outputTokens: u?.output_tokens ?? 0,
    cacheReadTokens: u?.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u?.cache_creation_input_tokens ?? 0,
  };
}

const hitResponseLimit = (stop: string | null) => stop === 'max_tokens' || stop === 'model_context_window_exceeded';

function earlierMessages(history: AnswerRequest['history']): Anthropic.Beta.Messages.BetaMessageParam[] {
  return history.flatMap(({ question, answer }) => [
    { role: 'user' as const, content: [{ type: 'text' as const, text: question }] },
    { role: 'assistant' as const, content: [{ type: 'text' as const, text: answer }] },
  ]);
}

const INPUT_LIMIT = 175_000;

function boundInput(text: string, documents: AiDocument[], imageAllowance = 0) {
  const bytes = Buffer.byteLength(text) + documents.reduce((sum, document) =>
    sum + Buffer.byteLength(document.text) + Buffer.byteLength(document.title) + 256, 0);
  if (bytes + imageAllowance > INPUT_LIMIT) throw new ProviderInputError('Provider request exceeds the reserved context limit');
  // Charge a token per UTF-8 byte, with headroom for provider framing and schema processing.
  return bytes + imageAllowance + INPUT_HEADROOM;
}

async function imageAllowance(images: NonNullable<StructuredRequest<unknown>['images']>) {
  if (images.length > 40) throw new ProviderInputError('Too many provider images');
  const pixels = await Promise.all(images.map(async ({ bytes }) => {
    if (bytes.byteLength > 5_000_000) throw new ProviderInputError('Provider image is too large');
    const { width, height } = await sharp(bytes, { limitInputPixels: 1_440_000 }).metadata();
    if (!width || !height || width > 1200 || height > 1200) throw new ProviderInputError('Provider image dimensions exceed the limit');
    return 4 * Math.ceil(width / 28) * Math.ceil(height / 28);
  }));
  return pixels.reduce((sum, count) => sum + count + 256, 0);
}

export function createClaudeAiProvider(client: ClaudeClient, evaluation = false,
  authorize?: (bounds: RequestTokenBounds) => Promise<void>): AiProvider {
  return {
    name: 'anthropic',
    ...(evaluation && {
      withDispatchAuthorization: (check) => createClaudeAiProvider(client, true, check),
    }),

    async answer(req) {
      if (evaluation && !authorize) throw new Error('Isolated evaluation requires a spending reservation.');
      const history = earlierMessages(req.history);
      const documents = toDocumentBlocks(req.documents, true);
      if (history.length) {
        const first = history[0]!;
        first.content = [...documents, ...(first.content as ContentBlock[])];
      }
      const context = req.supportingContext;
      const latest = context === undefined ? req.question : req.displayQuestion ?? req.question;
      const output = evaluation ? req.evaluationMaxTokens ?? 1800 : req.productionMaxTokens ?? 4000;
      const currentInput = boundInput(req.system + latest + (context ?? '') + JSON.stringify(req.history),
        req.documents, await imageAllowance(req.images ?? []));
      const optionalBytes = req.personalContext ? Buffer.byteLength(req.personalContext) + 64 : 0;
      const personal = optionalBytes && currentInput - INPUT_HEADROOM + optionalBytes <= INPUT_LIMIT ? req.personalContext : undefined;
      const input = currentInput + (personal ? optionalBytes : 0);
      const params = {
        model: CLAUDE_MODEL,
        max_tokens: output,
        ...(!evaluation && { betas: [FALLBACK_BETA], fallbacks: 'default' }),
        inference_geo: 'us',
        output_config: { effort: req.effort },
        system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
        messages: [...history, {
          role: 'user' as const,
          content: [...(history.length ? [] : documents), ...(context ? [{ type: 'text' as const, text: context }] : []),
            ...(personal ? [{ type: 'text' as const, text: personal }] : []),
            ...(req.images ?? []).map(({ bytes, mediaType }) => ({
              type: 'image' as const, source: { type: 'base64' as const, media_type: mediaType, data: Buffer.from(bytes).toString('base64') },
            })), { type: 'text' as const, text: latest }],
        }],
      } satisfies Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
      if (authorize) await authorize({ input, output });
      const deliveryOptions = evaluation && req.evaluationMaxTokens === 5200 ? { timeout: 90_000, maxRetries: 0 } : undefined;
      const { response, diagnostics } = await providerDispatch({ model: CLAUDE_MODEL, input, outputTokenLimit: output, images: req.images?.length ?? 0 },
        () => deliveryOptions ? client.beta.messages.create(params, deliveryOptions) : client.beta.messages.create(params));

      if (response.stop_reason === 'refusal') {
        return { text: '', citations: [], usage: usageOf(response.usage), model: response.model, refused: true, diagnostics };
      }
      let text = '';
      const citations: { documentKey: string; citedText: string }[] = [];
      for (const block of response.content) {
        if (block.type !== 'text') continue;
        text += block.text;
        for (const c of block.citations ?? []) {
          if (c.type === 'char_location' || c.type === 'page_location' || c.type === 'content_block_location') {
            const doc = req.documents[c.document_index];
            if (doc) citations.push({ documentKey: doc.key, citedText: c.cited_text });
          }
        }
      }
      return { text: text.trim(), citations, usage: usageOf(response.usage), model: response.model, refused: false, truncated: hitResponseLimit(response.stop_reason), personalContextIncluded: Boolean(personal), diagnostics };
    },

    async structured<T>(req: StructuredRequest<T>) {
      if (evaluation && !authorize) throw new Error('Isolated evaluation requires a spending reservation.');
      // Long jobs (rule drafting from a whole interview) get more output room and more time, but
      // fewer retries, so a person is never left waiting many minutes.
      const long = (req.maxTokens ?? 8000) > 8000;
      const format = betaZodOutputFormat(req.transport?.schema ?? req.schema);
      const input = boundInput(req.system + req.prompt + JSON.stringify(format), req.documents, await imageAllowance(req.images ?? []));
      const output = Math.min(req.maxTokens ?? (evaluation ? 2400 : 8000), evaluation ? 2400 : 32000);
      const params = {
        model: CLAUDE_MODEL,
        max_tokens: output,
        ...(!evaluation && { betas: [FALLBACK_BETA], fallbacks: 'default' }),
        inference_geo: 'us',
        output_config: { effort: req.effort, format },
        system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: [
          ...toDocumentBlocks(req.documents, false),
          ...(req.images ?? []).map((image) => ({
            type: 'image' as const,
            source: { type: 'base64' as const, media_type: image.mediaType, data: Buffer.from(image.bytes).toString('base64') },
          })),
          { type: 'text', text: req.prompt },
        ] }],
      } satisfies Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
      if (authorize) await authorize({ input, output });
      const report = { model: CLAUDE_MODEL, input, outputTokenLimit: output, images: req.images?.length ?? 0, schema: schemaComplexity(format.schema) };
      if (req.inspectStructuredResponse || req.transport) {
        const { response, diagnostics } = await providerDispatch(report, () => client.beta.messages.create(params));
        const refused = response.stop_reason === 'refusal';
        const truncated = hitResponseLimit(response.stop_reason);
        let data: T | null = null;
        let structuredFailure: ProviderDiagnostics['structuredFailure'];
        if (!refused && !truncated) {
          const text = response.content.flatMap((block) => block.type === 'text' ? [block.text] : []).join('').trim();
          if (!text) structuredFailure = 'missing_text';
          else {
            let value: unknown;
            try { value = JSON.parse(text); }
            catch { structuredFailure = 'invalid_json'; }
            if (!structuredFailure) {
              const normalized = req.transport ? req.transport.parse(value) : value;
              if (req.transport && normalized === null) structuredFailure = 'invalid_transport';
              else {
                const parsed = req.schema.safeParse(normalized);
                if (parsed.success) data = parsed.data;
                else structuredFailure = 'invalid_result';
              }
            }
          }
        }
        return { data, usage: usageOf(response.usage), model: response.model, refused, truncated, diagnostics: { ...diagnostics, structuredFailure } };
      }
      const { response, diagnostics } = await providerDispatch(report, () => client.beta.messages.parse(params,
        long && !evaluation ? { timeout: 300_000, maxRetries: 0 } : undefined,
      ));
      const refused = response.stop_reason === 'refusal';
      const truncated = hitResponseLimit(response.stop_reason);
      return {
        data: refused || truncated ? null : ((response.parsed_output as T | null) ?? null),
        usage: usageOf(response.usage),
        model: response.model,
        refused,
        truncated, diagnostics,
      };
    },
  };
}

export function createClaudeClient(apiKey: string, evaluation = false): ClaudeClient {
  return new Anthropic({ apiKey, maxRetries: 0, timeout: evaluation ? 45_000 : 120_000 });
}
