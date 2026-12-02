-- Capture the affected registrations at one instant. Ongoing and past attendance stays intact.
CREATE TABLE signup_releases AS
SELECT signups.rowid AS signup_id, signups.event_id, signups.status
FROM signups
JOIN members ON members.id = signups.member_id
JOIN events ON events.id = signups.event_id
WHERE members.status IN ('paused', 'removed')
  AND events.starts_at > CAST(unixepoch('subsec') * 1000 AS INTEGER);
--> statement-breakpoint
DELETE FROM signups WHERE rowid IN (SELECT signup_id FROM signup_releases);
--> statement-breakpoint
-- Rank the remaining queue by the same creation time and insertion-order tie break as a cancellation.
WITH room AS MATERIALIZED (
  SELECT events.id, events.capacity - count(confirmed.member_id) AS places
  FROM events
  LEFT JOIN signups AS confirmed ON confirmed.event_id = events.id AND confirmed.status = 'confirmed'
  WHERE events.id IN (SELECT event_id FROM signup_releases WHERE status = 'confirmed')
  GROUP BY events.id
), queue AS (
  SELECT signups.rowid AS signup_id, room.places,
    row_number() OVER (PARTITION BY signups.event_id ORDER BY signups.created_at, signups.rowid) AS position
  FROM signups
  JOIN room ON room.id = signups.event_id
  JOIN members ON members.id = signups.member_id
  WHERE signups.status = 'waiting' AND members.status = 'active'
)
UPDATE signups SET status = 'confirmed' WHERE rowid IN (
  SELECT signup_id FROM queue WHERE position <= places
);
--> statement-breakpoint
DROP TABLE signup_releases;
