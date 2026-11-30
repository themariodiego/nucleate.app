import { addDays, dateIn, dayOfDate, momentOf, type MailMessage } from '@nucleate/shared';
import { and, eq, gte, inArray, isNotNull, isNull, lt } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { digestSchedule, mailOff, mailQueue, members, tasks, xpLedger } from './schema';
import { settingsForTasks } from './settings';

// Carry calendar dates across the weekend first, then ask for nine at that date's own offset.
export function digestMonday(now: Date, zone: string) {
  const today = dateIn(now, zone);
  const weekday = new Date(today + 'T12:00:00Z').getUTCDay();
  const monday = addDays(today, (8 - weekday) % 7);
  const morning = momentOf(monday, 9, zone);
  return { next: morning > now ? morning : momentOf(addDays(monday, 7), 9, zone) };
}

function fromBoard(tx: Transaction, week: string, zone: string, now: Date): MailMessage {
  const done = tx
    .select({ title: tasks.title, name: members.name })
    .from(xpLedger)
    .innerJoin(tasks, eq(tasks.id, xpLedger.taskId))
    .innerJoin(members, eq(members.id, xpLedger.memberId))
    .where(
      and(
        eq(xpLedger.kind, 'task-approved'),
        gte(xpLedger.createdAt, momentOf(addDays(week, -7), 9, zone)),
        lt(xpLedger.createdAt, momentOf(week, 9, zone)),
      ),
    )
    .orderBy(xpLedger.createdAt, tasks.title)
    .all();
  const board = tx
    .select({ title: tasks.title, state: tasks.state, due: tasks.due })
    .from(tasks)
    .where(inArray(tasks.state, ['open', 'in progress', 'in review']))
    .orderBy(tasks.due, tasks.title)
    .all();
  const following = addDays(week, 7);
  return {
    kind: 'digest',
    summary: `Week of ${dayOfDate(week, zone, now)} · 09:00 ${zone}`,
    sections: [
      { heading: 'Done', lines: done.map((t) => t.title + ' — ' + t.name) },
      { heading: 'Open', lines: board.filter((t) => t.state === 'open').map((t) => t.title) },
      {
        heading: 'Due',
        lines: board.flatMap((t) =>
          t.due && t.due < following ? [dayOfDate(t.due, zone, now) + ' — ' + t.title] : [],
        ),
      },
    ],
  };
}

function subscriptions(tx: Transaction, missingOnly = false) {
  return tx
    .select({ id: members.id, zone: members.timeZone, schedule: digestSchedule })
    .from(members)
    .leftJoin(digestSchedule, eq(digestSchedule.memberId, members.id))
    .leftJoin(mailOff, and(eq(mailOff.memberId, members.id), eq(mailOff.kind, 'digest')))
    .where(
      and(
        eq(members.status, 'active'),
        isNotNull(members.email),
        isNull(mailOff.memberId),
        missingOnly ? isNull(digestSchedule.memberId) : undefined,
      ),
    );
}

export const needsDigestSchedule = (tx: Transaction) =>
  Boolean(subscriptions(tx, true).limit(1).get());

// The next date survives eviction. Its move and the email it becomes are one transaction.
// If the Worker was unavailable for several weeks, report the most recent due week once.
export function scheduleDigests(tx: Transaction, now: Date): Date | undefined {
  const active = subscriptions(tx).all();
  const fallback = settingsForTasks(tx).timeZone;
  const summaries = new Map<string, MailMessage>();
  let first: Date | undefined;
  for (const member of active) {
    const zone = member.zone ?? fallback;
    const before = member.schedule;
    let due = before?.dueAt;
    if (before?.zone !== zone || !due || due <= now) {
      const { next } = digestMonday(now, zone);
      let lastWeek = before?.lastWeek ?? null;
      if (before?.zone === zone && before.dueAt <= now) {
        const week = addDays(dateIn(next, zone), -7);
        if (!lastWeek || week > lastWeek) {
          const key = zone + '/' + week;
          const message = summaries.get(key) ?? fromBoard(tx, week, zone, now);
          summaries.set(key, message);
          tx.insert(mailQueue)
            .values({
              id: 'digest-' + member.id + '-' + week,
              memberId: member.id,
              kind: 'digest',
              path: '/board',
              message,
              createdAt: now,
            })
            .onConflictDoNothing()
            .run();
          lastWeek = week;
        }
      }
      const change = { zone, dueAt: next, lastWeek };
      tx.insert(digestSchedule)
        .values({ memberId: member.id, ...change })
        .onConflictDoUpdate({ target: digestSchedule.memberId, set: change })
        .run();
      due = next;
    }
    if (!first || due < first) first = due;
  }
  return first;
}
