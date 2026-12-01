CREATE TABLE instagram_connections (
  restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id),
  generation uuid NOT NULL DEFAULT gen_random_uuid(),
  account_id text,
  scoped_id text,
  username text,
  encrypted_token text,
  expires_at timestamptz,
  granted_scopes text[],
  issued_at timestamptz,
  renewed_at timestamptz,
  last_attempt_at timestamptz,
  last_synced_at timestamptz,
  last_error text CHECK (last_error IN ('expired','rate_limited','unavailable','reauthorize')),
  lease_id uuid,
  lease_until timestamptz,
  media jsonb NOT NULL DEFAULT '[]',
  previews jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE instagram_oauth_states (
  state_hash text PRIMARY KEY,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id),
  user_id uuid NOT NULL REFERENCES profiles(user_id),
  membership_id uuid NOT NULL REFERENCES memberships(id),
  browser_hash text NOT NULL,
  generation uuid NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX instagram_oauth_states_expiry ON instagram_oauth_states (expires_at);
ALTER TABLE instagram_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE instagram_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON instagram_connections, instagram_oauth_states FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON instagram_connections, instagram_oauth_states FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON instagram_connections, instagram_oauth_states FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;
  END IF;
END $$;
