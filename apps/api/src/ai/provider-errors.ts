import Anthropic from '@anthropic-ai/sdk';

export type ProviderFailure = 'provider_error' | 'provider_credentials' | 'provider_permissions' | 'provider_billing' |
  'provider_rate_limit' | 'provider_timeout' | 'provider_connection' | 'provider_model' | 'provider_input' |
  'provider_invalid_request' | 'provider_schema' | 'provider_unavailable';

export class ProviderInputError extends Error {}

export interface ProviderDiagnostics {
  model: string;
  input: number;
  outputTokenLimit: number;
  images: number;
  schema?: ReturnType<typeof schemaComplexity>;
  providerRequestId?: string;
  providerStatus?: number;
  stopReason?: string;
  usageReturned?: boolean;
  reportedOutputTokens?: number;
  structuredFailure?: 'missing_text' | 'invalid_json' | 'invalid_transport' | 'invalid_result';
}

export function schemaComplexity(schema: unknown) {
  const root = schema as Record<string, unknown>;
  let optional = 0, unions = 0, properties = 0, depth = 0;
  function visit(value: unknown, level: number, references: Set<string>) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    const node = value as Record<string, unknown>;
    depth = Math.max(depth, level);
    if (typeof node.$ref === 'string' && node.$ref.startsWith('#/') && !references.has(node.$ref)) {
      const target = node.$ref.slice(2).split('/').reduce<unknown>((object, key) =>
        object && typeof object === 'object' ? (object as Record<string, unknown>)[key.replaceAll('~1', '/').replaceAll('~0', '~')] : undefined, root);
      visit(target, level, new Set([...references, node.$ref]));
    }
    if (node.properties && typeof node.properties === 'object') {
      const required = new Set(Array.isArray(node.required) ? node.required : []);
      for (const [key, child] of Object.entries(node.properties)) {
        properties++;
        if (!required.has(key)) optional++;
        visit(child, level + 1, references);
      }
    }
    if (Array.isArray(node.anyOf) || Array.isArray(node.oneOf) || Array.isArray(node.type)) unions++;
    for (const key of ['anyOf', 'oneOf', 'allOf', 'prefixItems']) {
      const children = node[key];
      if (Array.isArray(children)) children.forEach(child => visit(child, level + 1, references));
    }
    visit(node.items, level + 1, references);
  }
  visit(schema, 0, new Set());
  return { optional, unions, properties, depth, bytes: Buffer.byteLength(JSON.stringify(schema)) };
}

export function safeProviderRequestId(value: unknown) {
  return typeof value === 'string' && /^req_[A-Za-z0-9_-]{1,120}$/.test(value) ? value : undefined;
}

export class ProviderDispatchError extends Error {
  constructor(cause: unknown, public readonly diagnostics: ProviderDiagnostics) {
    super('AI provider request failed', { cause });
  }
}

export function providerFailure(error: unknown): ProviderFailure {
  if (error instanceof ProviderDispatchError) return providerFailure(error.cause);
  if (!error || typeof error !== 'object') return 'provider_error';
  if (error instanceof ProviderInputError) return 'provider_input';
  const { status, name, message } = error as { status?: unknown; name?: unknown; message?: unknown };
  const detail = typeof message === 'string' ? message.slice(0, 2048) : '';
  if (status === 401 || name === 'AuthenticationError') return 'provider_credentials';
  if (status === 403 || name === 'PermissionDeniedError') return 'provider_permissions';
  if (status === 402 || (status === 400 && /(?:credit balance is too low|insufficient (?:api |prepaid )?credits)\b/i.test(detail))) return 'provider_billing';
  if (status === 429 || name === 'RateLimitError') return 'provider_rate_limit';
  if (status === 408 || status === 504 || error instanceof Anthropic.APIConnectionTimeoutError
    || name === 'APIConnectionTimeoutError' || name === 'TimeoutError') return 'provider_timeout';
  if (error instanceof Anthropic.APIConnectionError || name === 'APIConnectionError') return 'provider_connection';
  if (status === 404 || name === 'NotFoundError') return 'provider_model';
  if (status === 400 || status === 422) {
    return /schema.{0,60}(?:complex|invalid|unsupported|compil)|(?:optional parameters|union types|structured output schema)/i.test(detail)
      ? 'provider_schema' : 'provider_invalid_request';
  }
  if (typeof status === 'number' && status >= 500 && status <= 599) return 'provider_unavailable';
  return 'provider_error';
}

export async function providerDispatch<T extends object>(diagnostics: ProviderDiagnostics, run: () => Promise<T>) {
  try {
    const response = await run();
    const fields = response as { _request_id?: unknown; stop_reason?: unknown; usage?: { output_tokens?: number } };
    const stopReason = typeof fields.stop_reason === 'string' && [
      'end_turn', 'max_tokens', 'stop_sequence', 'refusal', 'tool_use', 'pause_turn', 'model_context_window_exceeded',
    ].includes(fields.stop_reason) ? fields.stop_reason : undefined;
    const reportedOutput = fields.usage?.output_tokens;
    return { response, diagnostics: { ...diagnostics, providerRequestId: safeProviderRequestId(fields._request_id),
      providerStatus: 200, stopReason, usageReturned: Boolean(fields.usage),
      reportedOutputTokens: typeof reportedOutput === 'number' && Number.isSafeInteger(reportedOutput) && reportedOutput >= 0 ? reportedOutput : undefined,
    } satisfies ProviderDiagnostics };
  } catch (cause) {
    const fields = (cause && typeof cause === 'object' ? cause : {}) as { requestID?: unknown; status?: unknown };
    throw new ProviderDispatchError(cause, { ...diagnostics, providerRequestId: safeProviderRequestId(fields.requestID),
      providerStatus: typeof fields.status === 'number' && fields.status >= 400 && fields.status < 600 ? fields.status : undefined,
      usageReturned: false });
  }
}
