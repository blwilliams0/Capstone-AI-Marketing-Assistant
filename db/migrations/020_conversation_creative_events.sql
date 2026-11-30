CREATE TABLE conversation_creative_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('review','recommendation','derivative')),
  asset_ids uuid[] NOT NULL CHECK (cardinality(asset_ids) BETWEEN 1 AND 3),
  reference_versions uuid[] NOT NULL DEFAULT '{}',
  live_references boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 24000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, restaurant_id, user_id) REFERENCES conversations(id, restaurant_id, user_id)
);
CREATE INDEX conversation_creative_events_thread ON conversation_creative_events(conversation_id, created_at DESC, id DESC);
ALTER TABLE conversation_creative_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON conversation_creative_events FROM PUBLIC;
CREATE TRIGGER conversation_creative_events_immutable BEFORE UPDATE OR DELETE ON conversation_creative_events
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
