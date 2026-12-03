-- Private opt-in and lightweight provenance. Existing chats and saved proposals are left intact.
CREATE TABLE advisor_conversation_recall (
  restaurant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  PRIMARY KEY (restaurant_id, user_id),
  FOREIGN KEY (restaurant_id, user_id) REFERENCES memberships (restaurant_id, user_id) ON DELETE RESTRICT
);

ALTER TABLE conversations ADD COLUMN deleted_at timestamptz;
ALTER TABLE conversation_messages
  ADD COLUMN personal_history_dependencies uuid[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(personal_history_dependencies) <= 2 AND (role = 'assistant' OR cardinality(personal_history_dependencies) = 0)),
  ADD COLUMN personal_history_references uuid[] NOT NULL DEFAULT '{}'
    CHECK (personal_history_references <@ personal_history_dependencies);

CREATE INDEX idx_advisor_owned_proposal_history ON audit_events (restaurant_id, actor_user_id, created_at DESC)
  WHERE action = 'knowledge.advisor_shared';

ALTER TABLE advisor_conversation_recall ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON advisor_conversation_recall, conversations, conversation_messages FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON advisor_conversation_recall, conversations, conversation_messages FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
