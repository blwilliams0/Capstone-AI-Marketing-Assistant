CREATE TABLE feed_baselines (
  restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id),
  revision integer NOT NULL CHECK (revision > 0),
  items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) <= 36)
);
ALTER TABLE feed_baselines ENABLE ROW LEVEL SECURITY;
ALTER TABLE visual_collections ADD COLUMN baseline_revision integer CHECK (baseline_revision >= 0);
ALTER TABLE feed_evaluations ADD COLUMN baseline_revision integer CHECK (baseline_revision >= 0);
ALTER TABLE feed_evaluations ADD COLUMN formal_photos jsonb NOT NULL DEFAULT '[]';
ALTER TABLE feed_evaluations ADD COLUMN excluded_positions jsonb NOT NULL DEFAULT '[]';
ALTER TABLE feed_evaluations ADD COLUMN reference_versions uuid[] NOT NULL DEFAULT '{}';
REVOKE ALL ON feed_baselines FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON feed_baselines FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
