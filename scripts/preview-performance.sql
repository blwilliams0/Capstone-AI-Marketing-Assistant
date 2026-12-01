BEGIN;
DO $$
DECLARE
  tenant uuid := '00000000-0000-0000-0000-00000000d3a0';
  manager uuid := '00000000-0000-0000-0000-000000000001';
  writer uuid := '00000000-0000-0000-0000-000000000003';
  item uuid := '00000000-0000-0000-0000-000000000e01';
  version uuid := '00000000-0000-0000-0000-000000000e02';
  approval uuid := '00000000-0000-0000-0000-000000000e03';
  measurement uuid;
  today date := (now() AT TIME ZONE 'America/Los_Angeles')::date;
  start_day date := date_trunc('month', today::timestamp)::date;
BEGIN
  INSERT INTO content_items (id, restaurant_id, title, created_by, is_demonstration)
    VALUES (item, tenant, 'DEMO: A fictional evening at The Pocket', writer, true)
    ON CONFLICT DO NOTHING;
  IF FOUND THEN
    INSERT INTO content_versions (id, item_id, restaurant_id, version, channel, audience, angle, caption, origin, created_by)
      VALUES (version, item, tenant, 1, 'instagram', 'locals', 'Fictional evening campaign',
        'Fictional practice caption for an evening in town.', 'human', writer);
    INSERT INTO approval_requests (id, restaurant_id, item_id, content_version_id, requested_by)
      VALUES (approval, tenant, item, version, writer);
    UPDATE approval_requests SET status='approved', decided_by=manager, decided_at=now() WHERE id=approval;
    INSERT INTO post_records (restaurant_id, item_id, content_version_id, approval_id, posted_by)
      VALUES (tenant, item, version, approval, writer);
  END IF;
  FOR measurement IN
    INSERT INTO performance_measurements (id, restaurant_id, metric, kind, period_start, period_end, channel, audience)
      VALUES
        ('00000000-0000-0000-0000-000000000e04', tenant, 'repeat_reservations', 'actual', start_day, today, 'all', 'all'),
        ('00000000-0000-0000-0000-000000000e05', tenant, 'hotel_referrals', 'actual', start_day, today, 'all', 'all'),
        ('00000000-0000-0000-0000-000000000e06', tenant, 'event_revenue', 'actual', start_day, today, 'all', 'all')
      ON CONFLICT DO NOTHING RETURNING id
  LOOP
    INSERT INTO performance_measurement_versions
      (measurement_id,restaurant_id,revision,value,collected_on,evidence_source,evidence_owner,coverage,notes,recorded_by)
      VALUES (measurement,tenant,1,CASE measurement::text WHEN '00000000-0000-0000-0000-000000000e04' THEN 12
        WHEN '00000000-0000-0000-0000-000000000e06' THEN 650 ELSE NULL END,
        today, CASE measurement::text WHEN '00000000-0000-0000-0000-000000000e06' THEN 'finance_summary'
        WHEN '00000000-0000-0000-0000-000000000e05' THEN 'referral_log' ELSE 'reservation_summary' END,
        'management','partial','Fictional month-to-date practice fixture.',manager);
    INSERT INTO performance_measurement_decisions (measurement_id,revision,decision,decided_by)
      VALUES (measurement,1,'verified',manager);
  END LOOP;
END $$;
COMMIT;
