ALTER TABLE content_items ADD COLUMN is_demonstration boolean NOT NULL DEFAULT false;
UPDATE content_items SET is_demonstration = true WHERE title ILIKE 'demo%';

CREATE TABLE performance_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id),
  metric text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('actual','target')),
  period_start date NOT NULL,
  period_end date NOT NULL CHECK (period_end >= period_start AND period_end - period_start < 366),
  channel text NOT NULL,
  audience text NOT NULL,
  UNIQUE (id, restaurant_id),
  UNIQUE (restaurant_id, metric, kind, period_start, period_end, channel, audience)
);
CREATE TABLE performance_measurement_versions (
  measurement_id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  value numeric(16,4) CHECK (value BETWEEN 0 AND 1000000000),
  collected_on date NOT NULL,
  evidence_source text NOT NULL,
  evidence_owner text NOT NULL,
  coverage text NOT NULL CHECK (coverage IN ('complete','partial','unknown')),
  notes text NOT NULL CHECK (length(notes) <= 300),
  recorded_by uuid NOT NULL REFERENCES profiles(user_id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (measurement_id, revision),
  FOREIGN KEY (measurement_id, restaurant_id) REFERENCES performance_measurements(id, restaurant_id)
);
CREATE TABLE performance_measurement_decisions (
  measurement_id uuid NOT NULL,
  revision integer NOT NULL,
  decision text NOT NULL CHECK (decision IN ('verified','rejected')),
  decided_by uuid NOT NULL REFERENCES profiles(user_id),
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (measurement_id, revision),
  FOREIGN KEY (measurement_id, revision) REFERENCES performance_measurement_versions(measurement_id, revision)
);
CREATE INDEX performance_measurements_period ON performance_measurements(restaurant_id, period_end);
CREATE TRIGGER performance_versions_immutable BEFORE UPDATE OR DELETE ON performance_measurement_versions
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER performance_decisions_immutable BEFORE UPDATE OR DELETE ON performance_measurement_decisions
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
ALTER TABLE performance_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE performance_measurement_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE performance_measurement_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON performance_measurements, performance_measurement_versions, performance_measurement_decisions FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON performance_measurements, performance_measurement_versions, performance_measurement_decisions FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
