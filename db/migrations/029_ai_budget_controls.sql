CREATE TABLE restaurant_ai_budgets (
  restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id),
  budget_usd numeric(12,2) NOT NULL CHECK (budget_usd BETWEEN 0 AND 10000),
  changed_by uuid NOT NULL REFERENCES profiles(user_id),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ai_spend_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id),
  task text NOT NULL,
  reserved_usd numeric(12,6) NOT NULL CHECK (reserved_usd > 0),
  actual_usd numeric(12,6) CHECK (actual_usd >= 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX ai_spend_period ON ai_spend_reservations(restaurant_id, started_at);
ALTER TABLE ai_usage_events ALTER COLUMN cost_usd DROP NOT NULL;
ALTER TABLE ai_usage_events ADD COLUMN pricing_version text NOT NULL DEFAULT 'legacy-fixed';
ALTER TABLE ai_usage_events ADD COLUMN reservation_id uuid REFERENCES ai_spend_reservations(id);
ALTER TABLE ai_usage_events ADD COLUMN feature text;
CREATE UNIQUE INDEX ai_usage_unique_reservation ON ai_usage_events(reservation_id) WHERE reservation_id IS NOT NULL;
ALTER TABLE restaurant_ai_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_spend_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON restaurant_ai_budgets, ai_spend_reservations, ai_usage_events FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON restaurant_ai_budgets, ai_spend_reservations, ai_usage_events FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
