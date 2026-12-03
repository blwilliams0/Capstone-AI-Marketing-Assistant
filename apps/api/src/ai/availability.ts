import type { AiCapabilityState, AssistantStatus } from '@the-pocket/shared';

/** Configuration readiness. Individual requests still require permission, consent and sufficient allowance. */
export function aiFeatureState(provider: AssistantStatus['provider'], enabled: boolean, budget: number): AiCapabilityState {
  if (provider === 'disabled') return 'unavailable';
  if (provider === 'anthropic' && !enabled) return 'disabled';
  if (budget === 0) return 'paused';
  return provider === 'mock' ? 'simulated' : 'available';
}
