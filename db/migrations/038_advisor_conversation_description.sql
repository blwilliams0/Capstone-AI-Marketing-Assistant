-- Owner-authored subtitles live on the already private conversation record.
ALTER TABLE conversations ADD COLUMN description text
  CHECK (description IS NULL OR (description = btrim(description) AND char_length(description) BETWEEN 1 AND 80));
