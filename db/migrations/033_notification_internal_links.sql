-- Keep the non-network-path rule when allowing planning entry links.
ALTER TABLE notifications DROP CONSTRAINT notifications_link_check;
ALTER TABLE notifications ADD CHECK (
  char_length(link) <= 200 AND left(link, 2) <> '//' AND
  (link ~ '^/[A-Za-z0-9/_-]*$'
   OR link ~ '^/(calendar|reminders)[?]entry=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
);
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
