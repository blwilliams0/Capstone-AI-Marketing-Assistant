-- One private onboarding record per authenticated restaurant membership.
CREATE TABLE studio_onboarding (
  restaurant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('paused', 'done')),
  step text,
  PRIMARY KEY (restaurant_id, user_id),
  FOREIGN KEY (restaurant_id, user_id) REFERENCES memberships (restaurant_id, user_id) ON DELETE RESTRICT,
  CHECK ((state = 'done' AND step IS NULL) OR (state = 'paused' AND step IS NOT NULL AND step ~ '^[a-z][a-z-]{0,39}$'))
);
ALTER TABLE studio_onboarding ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON studio_onboarding FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON studio_onboarding FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
