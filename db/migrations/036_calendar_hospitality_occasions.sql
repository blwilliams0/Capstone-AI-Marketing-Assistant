ALTER TABLE restaurants ADD COLUMN calendar_hospitality_occasions text[] NOT NULL DEFAULT '{}'
  CHECK (calendar_hospitality_occasions <@ ARRAY['cocktail', 'tourism', 'coffee', 'world-food', 'beaujolais']::text[]);
ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON restaurants FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON restaurants FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
