ALTER TABLE conversation_messages
  ADD COLUMN brand_review jsonb CHECK (brand_review IS NULL OR jsonb_typeof(brand_review) = 'object'),
  ADD COLUMN knowledge_dependencies uuid[] NOT NULL DEFAULT '{}';

ALTER TABLE conversation_creative_events
  ADD COLUMN knowledge_dependencies uuid[] NOT NULL DEFAULT '{}';

REVOKE ALL ON conversation_messages, conversation_creative_events FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON conversation_messages, conversation_creative_events FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
