export type ProviderFailure = 'provider_error' | 'provider_credentials' | 'provider_permissions' | 'provider_billing' |
  'provider_rate_limit' | 'provider_timeout' | 'provider_connection' | 'provider_model' | 'provider_input';

export class ProviderInputError extends Error {}

export function providerFailure(error: unknown): ProviderFailure {
  if (!error || typeof error !== 'object') return 'provider_error';
  if (error instanceof ProviderInputError) return 'provider_input';
  const { status, name, message } = error as { status?: unknown; name?: unknown; message?: unknown };
  if (status === 401 || name === 'AuthenticationError') return 'provider_credentials';
  if (status === 403 || name === 'PermissionDeniedError') return 'provider_permissions';
  if (status === 402 || (status === 400 && typeof message === 'string'
    && /(?:credit balance is too low|insufficient (?:api |prepaid )?credits)\b/i.test(message.slice(0, 2048)))) return 'provider_billing';
  if (status === 429 || name === 'RateLimitError') return 'provider_rate_limit';
  if (status === 408 || status === 504 || name === 'APIConnectionTimeoutError' || name === 'TimeoutError') return 'provider_timeout';
  if (name === 'APIConnectionError') return 'provider_connection';
  if (status === 404 || name === 'NotFoundError') return 'provider_model';
  return 'provider_error';
}
