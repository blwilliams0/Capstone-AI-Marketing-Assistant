ALTER TABLE advisor_documents DROP CONSTRAINT advisor_documents_content_check;
ALTER TABLE advisor_documents ALTER COLUMN conversation_id DROP NOT NULL;
ALTER TABLE advisor_documents ADD COLUMN owner_id uuid REFERENCES profiles(user_id);
ALTER TABLE advisor_documents ADD COLUMN format text CHECK (format IN ('txt','csv','pdf','docx','xlsx'));
ALTER TABLE advisor_documents ADD COLUMN size_bytes int CHECK (size_bytes BETWEEN 1 AND 5242880);
ALTER TABLE advisor_documents ADD COLUMN blocks jsonb;
ALTER TABLE advisor_documents ADD COLUMN removed_at timestamptz;
ALTER TABLE advisor_documents ADD COLUMN deleted_at timestamptz;
ALTER TABLE advisor_documents ADD COLUMN expires_at timestamptz;
UPDATE advisor_documents d SET owner_id = c.user_id, expires_at = d.created_at + interval '30 days'
FROM conversations c WHERE c.id = d.conversation_id AND c.restaurant_id = d.restaurant_id;
ALTER TABLE advisor_documents ALTER COLUMN owner_id SET NOT NULL;
ALTER TABLE advisor_documents ALTER COLUMN expires_at SET NOT NULL;
ALTER TABLE advisor_documents ADD CHECK (char_length(content) <= 8000);
ALTER TABLE advisor_documents ADD CHECK (blocks IS NULL OR (jsonb_typeof(blocks) = 'array' AND octet_length(blocks::text) <= 600000));
ALTER TABLE conversations ADD UNIQUE (id, restaurant_id, user_id);
ALTER TABLE advisor_documents ADD FOREIGN KEY (conversation_id, restaurant_id, owner_id)
  REFERENCES conversations(id, restaurant_id, user_id);
CREATE INDEX advisor_documents_owner_stage ON advisor_documents(restaurant_id, owner_id, expires_at) WHERE conversation_id IS NULL;
CREATE INDEX advisor_documents_cleanup ON advisor_documents(expires_at) WHERE deleted_at IS NULL;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
