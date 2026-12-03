import type { AiCapabilityState } from '@the-pocket/shared';

const labels: Record<AiCapabilityState, string> = {
  available: 'Available',
  simulated: 'Simulated',
  disabled: 'Disabled',
  unavailable: 'Unavailable',
  paused: 'Paused',
};

export function AiAvailability({ state }: { state?: AiCapabilityState }) {
  const explanation = state && {
    available: 'Live AI is enabled. Requests still require permission and sufficient allowance.',
    simulated: 'Practice uses a simulated response.',
    disabled: 'This AI feature is turned off in this environment.',
    unavailable: 'AI service availability could not be confirmed or the service is unconfigured.',
    paused: 'An administrator has paused AI requests for this workspace.',
  }[state];
  return <p role="status" className="text-sm text-studio-muted">
    {state ? <><strong>{labels[state]}.</strong> {explanation}</> : 'Checking AI availability…'}
  </p>;
}
