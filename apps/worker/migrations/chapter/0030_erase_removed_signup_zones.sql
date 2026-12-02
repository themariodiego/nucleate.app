UPDATE signups
SET device_zone = NULL
WHERE device_zone IS NOT NULL AND member_id IN (
  SELECT id FROM members WHERE status = 'removed'
);
