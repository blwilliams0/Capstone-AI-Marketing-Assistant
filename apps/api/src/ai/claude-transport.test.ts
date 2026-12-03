import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { conversationalPhotoReviewSchema, feedReviewResultSchema, visualEditResultSchema, visualReviewResultSchema } from '@the-pocket/shared';
import { z } from 'zod';
import { photoEditOutput, photoReviewOutput } from '../media/photo-output.js';
import { CLAUDE_MODEL, createClaudeAiProvider } from './claude.js';
import { providerFailure, schemaComplexity, ProviderDispatchError } from './provider-errors.js';

const recipe = { exposure: .2, warmth: .1, shadows: -.21, highlights: .15, saturation: .08, contrast: .1, sharpness: .1,
  crop: 'custom' as const, cropX: .12, cropScale: .72, customRatio: 1.5, rotation: 90 as const, version: 2 as const, tint: .2 };
const evidence = { observations: ['Visible tones differ.'], brandConsiderations: [], recommendations: [], verify: [] };
const conversationEvidence = { recommendation: 'minor_edits', visualReason: 'Warm highlights draw attention to the subject.',
  observation: 'The lower left falls into shadow.', nextStep: 'Open the lower shadows slightly.', verify: 'Confirm image rights.',
  placement: { placement: 'instagram_grid', suitability: 'possible', evidence: 'The subject remains legible.' } };
const complexity = (schema: z.ZodType) => schemaComplexity(betaZodOutputFormat(schema).schema);

function intercepted(reply: unknown, status = 200, stopReason = 'end_turn', blocks?: { type: string; text?: string; thinking?: string }[]) {
  const captured: Record<string, unknown>[] = [];
  const client = new Anthropic({ apiKey: 'fixture-only', baseURL: 'https://fixture.invalid', maxRetries: 0,
    fetch: async (_url, options) => {
      captured.push(JSON.parse(String(options?.body)));
      return new Response(JSON.stringify(status >= 400 ? reply : {
        id: 'msg_fixture', type: 'message', role: 'assistant', model: CLAUDE_MODEL, stop_reason: stopReason,
        stop_sequence: null, content: blocks ?? [{ type: 'text', text: JSON.stringify(reply) }],
        usage: { input_tokens: 100, output_tokens: 23 },
      }), { status, headers: { 'Content-Type': 'application/json', 'request-id': 'req_fixture' } });
    },
  });
  let bounds: unknown;
  return { captured, client, get bounds() { return bounds; },
    provider: createClaudeAiProvider(client, true, async (value) => { bounds = value; }) };
}

const request = { system: 'Fixture system', prompt: 'Fixture only', documents: [], effort: 'low' as const };
describe('installed Anthropic SDK structured transport', () => {
  it('serializes both photo reviews and relative editing inside the documented explicit limits', async () => {
    const image = await sharp({ create: { width: 8, height: 6, channels: 3, background: '#456' } }).jpeg().toBuffer();
    const presets = new Map();
    const variants = [false, true] as const;
    for (const detailed of variants) {
      const schema = detailed ? visualReviewResultSchema : conversationalPhotoReviewSchema;
      const transport = photoReviewOutput(detailed, presets);
      const fixture = intercepted({ ...(detailed ? evidence : conversationEvidence), suggestedRecipe: { adjustments: [{ field: 'rolloff', value: .2 }] } });
      const result = await fixture.provider.structured({ ...request, schema, transport, mock: () => evidence,
        maxTokens: detailed ? 2350 : 2400, images: [{ mediaType: 'image/jpeg', bytes: image }] });
      const body = fixture.captured[0] as { max_tokens: number; output_config: { effort: string; format: { schema: unknown } };
        messages: [{ content: { type:string; source?: { data: string; media_type: string } }[] }] };
      expect(complexity(schema).optional).toBeGreaterThan(24);
      expect(schemaComplexity(body.output_config.format.schema)).toEqual(complexity(transport.schema));
      expect(complexity(transport.schema).optional).toBeLessThanOrEqual(24);
      expect(complexity(transport.schema).unions).toBeLessThanOrEqual(16);
      expect(body.output_config.effort).toBe('low');
      expect(body.max_tokens).toBe(detailed ? 2350 : 2400);
      expect(body.messages[0].content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/jpeg', data: image.toString('base64') } });
      expect(result.data?.suggestedRecipe).toMatchObject({ rolloff: .2, version: 2 });
      if (!detailed) expect(result.data).toMatchObject({ recommendations: [conversationEvidence.nextStep],
        creative: { recommendation: 'minor_edits', placements: [conversationEvidence.placement] } });
      expect(result.diagnostics?.providerRequestId).toBe('req_fixture');
      expect(fixture.bounds).toMatchObject({ output: body.max_tokens });
      expect(fixture.captured).toHaveLength(1);
    }
    const fixture = intercepted({ rationale: 'Cooler and balanced', patch: { adjustments: [
      { field: 'warmth', value: -.03 }, { field: 'highlights', value: .04 }, { field: 'shadows', value: -.1 },
    ] } });
    const transport = photoEditOutput(recipe, presets);
    const result = await fixture.provider.structured({ ...request, schema: visualEditResultSchema,
      transport, maxTokens: 2000, mock: () => ({ recipe, rationale: 'Fixture' }) });
    expect(result.data).toMatchObject({ changedFields: ['warmth', 'highlights', 'shadows'],
    recipe: { ...recipe, warmth: -.03, highlights: .04, shadows: -.1 } });
    expect(complexity(visualEditResultSchema).optional).toBeGreaterThan(24);
    expect(complexity(transport.schema)).toMatchObject({ optional: 3, unions: 0 });
    expect(complexity(feedReviewResultSchema)).toMatchObject({ optional: 4, unions: 0 });
  });

  it('assembles the compact assessment from text blocks and records actual usage separately from the requested limit', async () => {
    const json = JSON.stringify({ ...conversationEvidence, observation: '   The lower left falls into shadow.  ' });
    const wire = intercepted(null, 200, 'end_turn', [
      { type: 'thinking', thinking: 'Not part of the assessment.' },
      { type: 'text', text: json.slice(0, 40) }, { type: 'text', text: json.slice(40) },
    ]);
    const result = await wire.provider.structured({ ...request, schema: conversationalPhotoReviewSchema,
      transport: photoReviewOutput(false, new Map()), maxTokens: 2400, mock: () => evidence });
    expect(result.data?.observations).toEqual(['The lower left falls into shadow.']);
    expect(result.truncated).toBe(false);
    expect(result.diagnostics).toMatchObject({ outputTokenLimit: 2400, reportedOutputTokens: 23, stopReason: 'end_turn' });
    expect(wire.captured).toHaveLength(1);
  });

  it.each([
    ['end_turn', [{ type: 'text', text: '{"recommendation":' }], 'invalid_json'],
    ['end_turn', [], 'missing_text'],
    ['end_turn', [{ type: 'text', text: JSON.stringify({ ...conversationEvidence, nextStep: ' '.repeat(5) }) }], 'invalid_transport'],
    ['end_turn', [{ type: 'text', text: JSON.stringify({ ...conversationEvidence, alternatePlacement: conversationEvidence.placement }) }], 'invalid_transport'],
    ['max_tokens', [{ type: 'text', text: JSON.stringify(conversationEvidence) }], undefined],
    ['model_context_window_exceeded', [{ type: 'text', text: '{"recommendation":' }], undefined],
  ] as const)('rejects incomplete photographic output with the correct stage (%s, %j)', async (stop, blocks, failure) => {
    const wire = intercepted(null, 200, stop, [...blocks]);
    const result = await wire.provider.structured({ ...request, schema: conversationalPhotoReviewSchema,
      transport: photoReviewOutput(false, new Map()), maxTokens: 2400, mock: () => evidence });
    expect(result.data).toBeNull();
    expect(result.truncated).toBe(stop !== 'end_turn');
    expect(result.diagnostics?.structuredFailure).toBe(failure);
    expect(result.usage.outputTokens).toBe(23);
    expect(wire.captured).toHaveLength(1);
  });

  it.each([
    [400, 'Schema is too complex for compilation', 'provider_schema'], [400, 'Invalid request', 'provider_invalid_request'],
    [401, 'unauthorized', 'provider_credentials'], [403, 'access denied', 'provider_permissions'],
    [400, 'credit balance is too low', 'provider_billing'], [429, 'rate limit', 'provider_rate_limit'],
    [529, 'overload', 'provider_unavailable'],
  ] as const)('classifies a real SDK HTTP %s error without copying its message into diagnostics', async (status, message, reason) => {
    const wire = intercepted({ type: 'error', error: { type: 'invalid_request_error', message: message + ' private payload' } }, status);
    const outcome = await wire.provider.structured({ ...request, schema: visualEditResultSchema,
      transport: photoEditOutput(recipe, new Map()), mock: () => ({ recipe, rationale: 'Fixture' }) }).catch(error => error);
    expect(outcome).toBeInstanceOf(ProviderDispatchError);
    expect(providerFailure(outcome)).toBe(reason);
    expect(outcome.diagnostics).toMatchObject({ providerStatus: status, providerRequestId: 'req_fixture', usageReturned: false });
    expect(JSON.stringify(outcome.diagnostics)).not.toContain('private payload');
    expect(wire.captured).toHaveLength(1);
  });

  it.each(['end_turn', 'max_tokens'])('retains verified usage for an invalid or cut-off photo reply (%s)', async stop => {
    const wire = intercepted({ rationale: 'fixture', patch: { adjustments: [{ field: 'crop', value: 0 }] } }, 200, stop);
    const result = await wire.provider.structured({ ...request, schema: visualEditResultSchema,
      transport: photoEditOutput(recipe, new Map()), mock: () => ({ recipe, rationale: 'Fixture' }) });
    expect(result.data).toBeNull();
    expect(result.truncated).toBe(stop === 'max_tokens');
    expect(result.usage).toMatchObject({ inputTokens: 100, outputTokens: 23 });
  });
});

it('keeps the successful Feed Planner schema and ordered images as the positive control', async () => {
  const images = await Promise.all(['#14231e', '#364438', '#ae9c80'].map(background =>
    sharp({ create: { width: 8, height: 6, channels: 3, background } }).jpeg().toBuffer()));
  const reply = {
    observations: ['Positions 1 and 2 show the same subject with different tones.'],
    suggestions: ['Replace a duplicate to improve variety.'], uncertainty: 'Check rights before use.',
    findings: [{ position: 3, observation: 'Verify the visible third-party brand.' }],
  };
  const wire = intercepted(reply);
  const result = await wire.provider.structured({ ...request, schema: feedReviewResultSchema, maxTokens: 1800, mock: () => reply,
    images: images.map(bytes => ({ bytes, mediaType: 'image/jpeg' })) });
  const body = wire.captured[0] as { output_config: { format: { schema: unknown } }; messages: [{ content: { source?: { data: string } }[] }] };
  expect(body.output_config.format.schema).toEqual(betaZodOutputFormat(feedReviewResultSchema).schema);
  expect(body.messages[0].content.flatMap(block => block.source?.data ?? [])).toEqual(images.map(bytes => bytes.toString('base64')));
  expect(wire.captured).toHaveLength(1);
  expect(result.data).toEqual(reply);
});

it('keeps earlier assistant questions out of the current employee message', async () => {
  const wire = intercepted('Fictional captions');
  await wire.provider.answer({ system: request.system, documents: [], question: 'Wrapped input',
    displayQuestion: 'Give me three short Instagram captions for that campaign.',
    supportingContext: 'Eligible private context for the fictional campaign only.',
    history: [{ question: 'A fictional campaign called A Seat at Our Table. No emojis or hashtags.',
      answer: 'Two quick questions so I can take this further' }], effort: 'low' });
  expect(wire.captured[0]?.messages).toEqual([
    { role: 'user', content: [{ type: 'text', text: 'A fictional campaign called A Seat at Our Table. No emojis or hashtags.' }] },
    { role: 'assistant', content: [{ type: 'text', text: 'Two quick questions so I can take this further' }] },
    { role: 'user', content: [{ type: 'text', text: 'Eligible private context for the fictional campaign only.' },
      { type: 'text', text: 'Give me three short Instagram captions for that campaign.' }] },
  ]);
});

it.each([false, true])('distinguishes transport interruption or deadline without retry (%s)', async deadline => {
  let sent = 0;
  const client = new Anthropic({ apiKey: 'fixture-only', baseURL: 'https://fixture.invalid', maxRetries: 0, timeout: 25,
    fetch: async (_url, options) => {
      sent++;
      if (!deadline) throw new TypeError('fixture connection interrupted');
      return new Promise((_resolve, reject) => options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));
    },
  });
  const provider = createClaudeAiProvider(client, true, async () => {});
  const result = await provider.answer({ system: '', documents: [], question: 'Fixture', history: [], effort: 'low' }).catch(error => error);
  expect(providerFailure(result)).toBe(deadline ? 'provider_timeout' : 'provider_connection');
  expect(sent).toBe(1);
});

it('authorizes the same output bound sent for complex isolated answers without changing simple answers', async () => {
  for (const allowance of [undefined, 2400, 3600, 5200] as const) {
    const wire = intercepted('Completed fixture answer');
    await wire.provider.answer({ system: 'Fixture system', documents: [], question: 'Fixture', history: [],
      evaluationMaxTokens: allowance, effort: 'medium' });
    const output = allowance ?? 1800;
    expect(wire.bounds).toMatchObject({ output });
    expect(wire.captured[0]?.max_tokens).toBe(output);
    expect(wire.captured).toHaveLength(1);
  }
});

it('sends the bounded production allowance, keeps model defaults and uses one dispatch', async () => {
  for (const allowance of [undefined, 6500] as const) {
    const wire = intercepted('Completed fixture answer', 200, 'end_turn', [{ type: 'text', text: 'All sections delivered.' }]);
    const result = await createClaudeAiProvider(wire.client).answer({ system: 'Fixture system', documents: [], question: 'Fixture', history: [],
      productionMaxTokens: allowance, effort: 'medium' });
    expect(wire.captured).toHaveLength(1);
    expect(wire.captured[0]).toMatchObject({ max_tokens: allowance ?? 4000, output_config: { effort: 'medium' }, fallbacks: 'default' });
    expect(wire.captured[0]).not.toHaveProperty('thinking');
    expect(result).toMatchObject({ truncated: false, usage: { outputTokens: 23 } });
  }
});

it('reserves the added personal UTF-8 input and drops it first at the provider ceiling', async () => {
  const request = { system: 'Fixture system', documents: [], question: 'Continue that campaign.', history: [],
    effort: 'medium' as const, evaluationMaxTokens: 5200 as const, productionMaxTokens: 6500 as const };
  const personalContext = 'Fictional prior work 🥐';
  const wire = intercepted('Fixture');
  await wire.provider.answer(request);
  const base = wire.bounds as { input: number; output: number };
  const withHistory = await wire.provider.answer({ ...request, personalContext });
  expect(withHistory.personalContextIncluded).toBe(true);
  expect(wire.bounds).toEqual({ input: base.input + Buffer.byteLength(personalContext) + 64, output: 5200 });
  expect(JSON.stringify(wire.captured.at(-1)?.messages)).toContain(personalContext);
  const atLimit = { ...request, displayQuestion: request.question, supportingContext: 'x'.repeat(174_900) };
  await wire.provider.answer(atLimit);
  const largeBase = wire.bounds;
  const omitted = await wire.provider.answer({ ...atLimit, personalContext });
  expect(omitted.personalContextIncluded).toBe(false);
  expect(wire.bounds).toEqual(largeBase);
  expect(JSON.stringify(wire.captured.at(-1)?.messages)).not.toContain(personalContext);
  expect(wire.captured).toHaveLength(4);
});
