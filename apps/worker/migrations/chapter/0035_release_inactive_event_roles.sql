-- Keep the assignment once an event has started, including when the member later leaves.
UPDATE event_roles SET holder_id = NULL
WHERE holder_id IN (SELECT id FROM members WHERE status IN ('paused', 'removed'))
  AND event_id IN (SELECT id FROM events WHERE starts_at > CAST(unixepoch('subsec') * 1000 AS INTEGER));
