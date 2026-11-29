-- Record only explicitly submitted attachment IDs, separate from conversation replay dependencies.
ALTER TABLE conversation_messages
  ADD COLUMN submitted_document_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(submitted_document_ids) <= 3),
  ADD COLUMN submitted_photo_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(submitted_photo_ids) <= 3);
ALTER TABLE conversation_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE conversation_messages FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON conversation_messages FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
