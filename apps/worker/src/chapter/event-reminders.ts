import { addDays, dateIn, momentOf, nudgeRules, type Notifications } from '@nucleate/shared';
import { and, desc, eq, gt, isNotNull, isNull } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { eventReminders, events, members, signups } from './schema';
import { settingsForTasks } from './settings';

/** The previous calendar day on the recipient's clock, including daylight-saving changes. */
export function remindAboutEvents(tx: Transaction, now: Date) {
  const rows = tx
    .select({
      eventId: events.id,
      memberId: members.id,
      start: events.startsAt,
      zone: members.timeZone,
      signupZone: signups.deviceZone,
    })
    .from(signups)
    .innerJoin(events, eq(events.id, signups.eventId))
    .innerJoin(members, eq(members.id, signups.memberId))
    .leftJoin(
      eventReminders,
      and(eq(eventReminders.eventId, events.id), eq(eventReminders.memberId, members.id)),
    )
    .where(
      and(
        isNull(eventReminders.id),
        eq(signups.status, 'confirmed'),
        eq(members.status, 'active'),
        isNotNull(events.publishedAt),
        gt(events.startsAt, now),
      ),
    )
    .all();
  let wake: Date | undefined;
  if (!rows.length) return wake;
  const chapterZone = settingsForTasks(tx).timeZone;
  const deadlines = new Map<string, { day: string; due: Date }>();
  for (const row of rows) {
    const zone = row.zone ?? row.signupZone ?? chapterZone;
    const key = `${row.start.getTime()}/${zone}`;
    let deadline = deadlines.get(key);
    if (!deadline) {
      const day = addDays(dateIn(row.start, zone), -1);
      deadline = { day, due: momentOf(day, nudgeRules.morningHour, zone) };
      deadlines.set(key, deadline);
    }
    const { day, due } = deadline;
    if (due > now) {
      if (!wake || due < wake) wake = due;
    } else if (dateIn(now, zone) === day) {
      tx.insert(eventReminders)
        .values({
          id: crypto.randomUUID(),
          eventId: row.eventId,
          memberId: row.memberId,
          createdAt: now,
        })
        .onConflictDoNothing()
        .run();
    }
  }
  return wake;
}

export function eventNotices(
  tx: Transaction,
  memberId: string,
  limit: number,
  unread: boolean,
): Notifications['notifications'] {
  return tx
    .select({
      id: eventReminders.id,
      at: eventReminders.createdAt,
      eventId: events.id,
      title: events.title,
    })
    .from(eventReminders)
    .innerJoin(events, eq(events.id, eventReminders.eventId))
    .where(
      and(
        eq(eventReminders.memberId, memberId),
        unread ? eq(eventReminders.read, false) : undefined,
      ),
    )
    .orderBy(desc(eventReminders.createdAt), eventReminders.id)
    .limit(limit)
    .all()
    .map((row) => ({
      kind: 'event-reminder',
      id: 'event:' + row.id,
      at: row.at.toISOString(),
      subject: { kind: 'scheduled-event', id: row.eventId, title: row.title },
    }));
}
