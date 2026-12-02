-- Private, unsubmitted drafts attached to an owned Advisor reply. Existing table RLS and grants apply.
ALTER TABLE conversation_messages ADD COLUMN knowledge_suggestions jsonb
  CHECK (knowledge_suggestions IS NULL OR
    (jsonb_typeof(knowledge_suggestions) = 'array' AND jsonb_array_length(knowledge_suggestions) <= 3));
