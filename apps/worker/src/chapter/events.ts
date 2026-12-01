import type { Events, ScheduledEvent } from '@nucleate/shared';
import { and, count, eq, isNotNull } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { events, signups } from './schema';

/** An event stays in Upcoming while it is under way. Past events are newest first. */
export function eventsFor(tx: Transaction, now: Date): Events {
  const { id, title, startsAt, endsAt } = events;
  const rows = tx
    .select({ id, title, startsAt, endsAt })
    .from(events)
    .where(isNotNull(events.publishedAt))
    .orderBy(startsAt, id)
    .all();
  const result: Events = { upcoming: [], past: [] };
  for (const row of rows) {
    const group = row.endsAt > now ? result.upcoming : result.past;
    group.push({ id: row.id, title: row.title, startsAt: row.startsAt.toISOString() });
  }
  result.past.reverse();
  return result;
}

export function eventFor(tx: Transaction, id: string): ScheduledEvent | undefined {
  const row = tx
    .select()
    .from(events)
    .where(and(eq(events.id, id), isNotNull(events.publishedAt)))
    .get();
  if (!row?.publishedAt) return undefined;
  const confirmed =
    tx
      .select({ n: count() })
      .from(signups)
      .where(and(eq(signups.eventId, id), eq(signups.status, 'confirmed')))
      .get()?.n ?? 0;
  return {
    id,
    title: row.title,
    description: row.description,
    location: row.location,
    audience: row.audience,
    publishedAt: row.publishedAt.toISOString(),
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    placesLeft: Math.max(0, row.capacity - confirmed),
  };
}
