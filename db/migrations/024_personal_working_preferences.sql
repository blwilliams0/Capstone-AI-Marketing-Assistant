ALTER TABLE advisor_preferences
  ADD COLUMN style text NOT NULL DEFAULT 'none' CHECK (style IN ('none','direct','collaborative')),
  ADD COLUMN photography text NOT NULL DEFAULT 'none' CHECK (photography IN ('none','natural','warm','neutral')),
  ADD COLUMN format text NOT NULL DEFAULT 'none' CHECK (format IN ('none','bullets','prose','checklist')),
  ADD COLUMN approach text NOT NULL DEFAULT 'none' CHECK (approach IN ('none','storytelling','local_retention','visitor_discovery'));

REVOKE ALL ON advisor_preferences FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON advisor_preferences FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
