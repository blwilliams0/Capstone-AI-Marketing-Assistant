-- Extend diagnostic categories without changing any existing hold or usage entry.
ALTER TABLE ai_spend_reservations DROP CONSTRAINT ai_spend_reservations_failure_reason_check;
ALTER TABLE ai_spend_reservations ADD CONSTRAINT ai_spend_reservations_failure_reason_check
  CHECK (failure_reason IN (
    'usage_unavailable', 'provider_error', 'provider_credentials', 'provider_permissions',
    'provider_billing', 'provider_rate_limit', 'provider_timeout', 'provider_connection', 'provider_model', 'provider_input',
    'provider_invalid_request', 'provider_schema', 'provider_unavailable'
  ));
