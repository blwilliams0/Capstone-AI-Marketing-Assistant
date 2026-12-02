-- Legacy replies have unknown completion. This field records new provider outcomes without rewriting history.
ALTER TABLE conversation_messages ADD COLUMN response_completion text
  CHECK (response_completion IS NULL OR (role = 'assistant' AND response_completion IN ('complete','truncated','refused')));
