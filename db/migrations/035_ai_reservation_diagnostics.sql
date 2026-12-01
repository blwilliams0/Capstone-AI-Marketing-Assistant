-- Existing holds and usage retain their original amounts and settlement state.
ALTER TABLE ai_spend_reservations
  ADD COLUMN input_token_bound integer CHECK (input_token_bound BETWEEN 1 AND 200000),
  ADD COLUMN output_token_limit integer CHECK (output_token_limit BETWEEN 1 AND 32000),
  ADD COLUMN failure_reason text CHECK (failure_reason IN (
    'usage_unavailable', 'provider_error', 'provider_credentials', 'provider_permissions',
    'provider_billing', 'provider_rate_limit', 'provider_timeout', 'provider_connection', 'provider_model', 'provider_input'
  ));
ALTER TABLE ai_spend_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ai_spend_reservations FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON ai_spend_reservations FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
