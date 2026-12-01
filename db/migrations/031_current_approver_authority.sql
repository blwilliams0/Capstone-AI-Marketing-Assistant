CREATE OR REPLACE FUNCTION post_record_before_insert() RETURNS TRIGGER AS $$
DECLARE
  v_req approval_requests%ROWTYPE;
BEGIN
  SELECT * INTO v_req FROM approval_requests WHERE id = NEW.approval_id FOR UPDATE;
  IF v_req.status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'only an approved post can be marked as posted';
  END IF;
  PERFORM 1 FROM memberships m
    WHERE m.restaurant_id=NEW.restaurant_id AND m.user_id=v_req.decided_by
      AND m.status='active' AND m.role IN ('admin','approver') AND (NOT v_req.self_approved OR m.role='admin')
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the original approver no longer has authority';
  END IF;
  IF v_req.item_id <> NEW.item_id OR v_req.content_version_id <> NEW.content_version_id OR v_req.restaurant_id <> NEW.restaurant_id THEN
    RAISE EXCEPTION 'post record does not match its approval';
  END IF;
  IF NOT member_has_role(NEW.restaurant_id, NEW.posted_by, ARRAY['admin', 'approver', 'contributor']) THEN
    RAISE EXCEPTION 'only active staff can record a post';
  END IF;
  PERFORM 1 FROM content_items WHERE id = NEW.item_id AND archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this post has been archived';
  END IF;
  IF knowledge_is_stale((SELECT knowledge_version_ids FROM content_versions WHERE id = NEW.content_version_id)) THEN
    RAISE EXCEPTION 'this post relies on knowledge that has changed; update it before posting';
  END IF;
  NEW.digest := v_req.digest;
  NEW.posted_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER FUNCTION post_record_before_insert() SET search_path = public, pg_temp;
REVOKE ALL ON post_records FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON post_records FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
