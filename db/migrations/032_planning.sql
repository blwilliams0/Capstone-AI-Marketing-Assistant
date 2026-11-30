CREATE TABLE planning_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id),
  owner_id uuid NOT NULL REFERENCES profiles(user_id),
  assignee_id uuid REFERENCES profiles(user_id),
  kind text NOT NULL CHECK (kind IN ('event', 'reminder')),
  visibility text NOT NULL CHECK (visibility IN ('personal', 'team', 'assigned')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'complete', 'cancelled', 'deleted')),
  payload jsonb NOT NULL,
  local_day date NOT NULL,
  end_day date NOT NULL,
  due_at timestamptz NOT NULL,
  snoozed_until timestamptz,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  repeat_anchor integer NOT NULL CHECK (repeat_anchor BETWEEN 1 AND 31),
  changed_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((visibility = 'assigned') = (assignee_id IS NOT NULL)),
  CHECK (end_day >= local_day)
);
CREATE INDEX planning_range_idx ON planning_entries (restaurant_id, local_day, end_day);
CREATE INDEX planning_dispatch_idx ON planning_entries (restaurant_id, due_at) WHERE status = 'open';

CREATE TABLE planning_notification_preferences (
  restaurant_id uuid NOT NULL REFERENCES restaurants(id),
  user_id uuid NOT NULL REFERENCES profiles(user_id),
  settings jsonb NOT NULL,
  PRIMARY KEY (restaurant_id, user_id)
);

CREATE TABLE planning_email_receipts (
  restaurant_id uuid NOT NULL REFERENCES restaurants(id),
  user_id uuid NOT NULL REFERENCES profiles(user_id),
  dedupe_key text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, user_id, dedupe_key)
);

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications DROP CONSTRAINT notifications_link_check;
ALTER TABLE notifications ADD CHECK (char_length(link) <= 200 AND
  (link ~ '^/[A-Za-z0-9/_-]*$' OR link ~ '^/(calendar|reminders)[?]entry=[0-9a-f-]{36}$'));
ALTER TABLE notifications ADD CHECK (kind IN ('post_due', 'post_overdue', 'post_not_submitted', 'approval_waiting', 'fact_expiring', 'fact_expired', 'planning_event', 'manual_reminder'));

ALTER TABLE planning_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE planning_notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE planning_email_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON planning_entries, planning_notification_preferences, planning_email_receipts FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON planning_entries, planning_notification_preferences, planning_email_receipts FROM %I', role_name);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
