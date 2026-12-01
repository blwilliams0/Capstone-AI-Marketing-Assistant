CREATE TABLE advisor_routine_consent (
  restaurant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  policy_version text NOT NULL CHECK (char_length(policy_version) BETWEEN 1 AND 50),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, user_id),
  FOREIGN KEY (restaurant_id, user_id) REFERENCES memberships (restaurant_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX idx_conversations_paged_history ON conversations (restaurant_id, user_id, created_at DESC, id DESC);

ALTER TABLE advisor_routine_consent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON advisor_routine_consent FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON advisor_routine_consent FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
