import {
  answerBy,
  askAt,
  canBecome,
  dateIn,
  dueSoonDay,
  momentOf,
  nudgeRules,
  snoozedUntil,
} from '@nucleate/shared';
import { and, eq, getTableColumns, isNotNull, sql, type SQL } from 'drizzle-orm';
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { Transaction } from './chapter-store';
import { nudge, tell } from './notifications';
import { lastActivityOf, questionOf } from './quiet';
import {
  auditLog,
  comments,
  importRequests,
  invitations,
  joinRequests,
  members,
  notifications,
  onboardingSteps,
  onboardingProgress,
  photos,
  feedFeedback,
  focusSessions,
  publications,
  settings,
  submissions,
  taskEvents,
  tasks,
  teamMembers,
  teams,
  seasons,
  perks,
  perkRequests,
  goals,
  goalTasks,
  opportunities,
  opportunitySaves,
  partners,
  partnerContacts,
  partnerContactLogs,
  partnerReminders,
  partnerRequests,
  feedback,
  feedbackNotifications,
  xpLedger,
} from './schema';
import { settingsForTasks } from './settings';
import {
  freed,
  happened,
  onBoard,
  reviewerIdFor,
  reviewers,
  told,
  type Reviewers,
  type TaskAnswer,
} from './tasks';

type Member = typeof members.$inferSelect;
type Row = typeof tasks.$inferSelect;

/** What a pass of the nudges leaves the store with: when to wake next, if ever, and whether a task moved. */
export interface Nudged {
  wake: Date | undefined;
  moved: boolean;
}

/** Every task somebody is working on: what the nudges are about. A task in review waits on its reviewer, not its holder. */
const heldTasks = (tx: Transaction) =>
  tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.state, 'in progress'), isNotNull(tasks.holderId)))
    .all();

/**
 * Returns a task to Open whose holder was asked whether they are still on it and did not answer
 * in time (story 3.7): `in progress → open` of the one table, an event under the holder's name
 * that the activity shows, the holder told that it is open again (`unanswered`), and its
 * coordinator told (`returned`), by the rule of answer A7 (the team's coordinator, else the
 * publisher, else a lead; nobody where the rule names nobody).
 */
function returnTask(tx: Transaction, row: Row, holder: string, who: Reviewers, now: Date): boolean {
  if (!canBecome(row.state, 'open')) return false;
  tx.update(tasks).set(freed(now)).where(eq(tasks.id, row.id)).run();
  happened(tx, row.id, holder, 'returned', '', now);
  tell(tx, holder, 'unanswered', row.id, holder, now);
  const coordinator = reviewerIdFor(row, holder, who);
  if (coordinator) tell(tx, coordinator, 'returned', row.id, holder, now);
  return true;
}

/**
 * One pass of the nudges at `now`, inside the chapter's own store (story 3.7): writes every nudge
 * that is due, returns every task whose holder did not answer in time, and says when the store
 * should wake next. A due date is a day of the chapter's calendar (story 3.1), so its two nudges go
 * out at the chapter's morning, nine by its clock (`nudgeRules`), two days before and on the day;
 * a task first held later that day is nudged at once. A task nothing has happened to for a week
 * asks its holder whether they are still on it, and three days without an answer return it. A
 * snooze puts the question off, and the question alone: a due date's nudge inside the snoozed day
 * goes out. A nudge is written once a day for its task and
 * kind, whatever wakes the store (`nudge` in `notifications.ts`), so a pass that runs twice writes
 * nothing twice. The next wake is the earliest moment anything will be due, strictly after `now`.
 */
export function nudgePass(tx: Transaction, now: Date): Nudged {
  const { timeZone } = settingsForTasks(tx);
  const today = dateIn(now, timeZone);
  const wakes: number[] = [];
  const later = (moment: Date) => {
    if (moment.getTime() > now.getTime()) wakes.push(moment.getTime());
  };
  let moved = false;
  let who: Reviewers | undefined;
  for (const row of heldTasks(tx)) {
    const holder = row.holderId ?? '';
    // Asked and unanswered for three days: it goes back to Open, and nothing else is due about it.
    const activity = lastActivityOf(tx, row);
    const asked = questionOf(tx, row, activity);
    if (asked && answerBy(asked) <= now) {
      moved = returnTask(tx, row, holder, (who ??= reviewers(tx)), now) || moved;
      continue;
    }
    if (row.due) {
      const days = [
        ['due-soon', dueSoonDay(row.due)],
        ['due-today', row.due],
      ] as const;
      for (const [kind, day] of days) {
        const morning = momentOf(day, nudgeRules.morningHour, timeZone);
        if (day === today && morning <= now) nudge(tx, holder, kind, row.id, today, now);
        else if (day >= today) later(morning);
      }
    }
    if (asked) later(answerBy(asked));
    else {
      // A snoozed question is asked again as the snooze ends, where a week's quiet came first.
      const ask = new Date(Math.max(askAt(activity).getTime(), row.snoozedUntil?.getTime() ?? 0));
      // Asked now, the holder has three days to answer: the store wakes then.
      if (ask <= now) later(answerBy(nudge(tx, holder, 'quiet', row.id, today, now) ? now : ask));
      else later(ask);
    }
  }
  return { wake: wakes.length > 0 ? new Date(Math.min(...wakes)) : undefined, moved };
}

/** A task its holder answers for: theirs, in progress, with the question standing; or why not. */
function askedOf(
  tx: Transaction,
  actor: Member,
  id: string,
): { row: Row } | { refused: 'noTask' | 'moved' } | undefined {
  const row = onBoard(tx, id);
  if (!row) return { refused: 'noTask' };
  if (row.holderId !== actor.id) return undefined;
  if (row.state !== 'in progress') return { refused: 'moved' };
  return { row };
}

/**
 * The holder says they are still on a task they were asked about (story 3.7): one event under
 * their name, which is activity, so the question is answered and the week starts anew. For the
 * holder alone, 403 for anybody else; a task not in progress, or one nobody asked about, is
 * `moved`.
 */
export function stillOnIt(tx: Transaction, actor: Member, id: string, now: Date): TaskAnswer {
  const found = askedOf(tx, actor, id);
  if (!found || 'refused' in found) return found;
  if (!questionOf(tx, found.row)) return { refused: 'moved' };
  happened(tx, id, actor.id, 'still-on-it', '', now);
  return told(tx, found.row, actor);
}

/**
 * The holder snoozes the question about a task they were asked about (story 3.7): it is put off
 * for a day (`nudgeRules.snoozeForHours`) and then asked again; a due date's nudge is not put off.
 * Once for each time a task is held: a second snooze is `snoozed`, asked before the question is,
 * so that it is refused for that reason and no other. For the holder alone.
 */
export function snoozeTask(tx: Transaction, actor: Member, id: string, now: Date): TaskAnswer {
  const found = askedOf(tx, actor, id);
  if (!found || 'refused' in found) return found;
  if (found.row.snoozedUntil) return { refused: 'snoozed' };
  if (!questionOf(tx, found.row)) return { refused: 'moved' };
  const change = { snoozedUntil: snoozedUntil(now), updatedAt: now };
  tx.update(tasks).set(change).where(eq(tasks.id, id)).run();
  return told(tx, { ...found.row, ...change }, actor);
}

/** What days passing moves, by table: every column that holds a moment, and every one that holds a day of the calendar (a due date, the day a nudge is for). */
const aged: { table: SQLiteTable; moments: SQLiteColumn[]; days?: SQLiteColumn[] }[] = [
  {
    table: tasks,
    moments: [
      ...[tasks.createdAt, tasks.publishedAt, tasks.updatedAt, tasks.decidedAt],
      ...[tasks.heldAt, tasks.snoozedUntil],
    ],
    days: [tasks.due],
  },
  { table: taskEvents, moments: [taskEvents.createdAt] },
  { table: comments, moments: [comments.createdAt, comments.editedAt] },
  { table: submissions, moments: [submissions.createdAt] },
  { table: notifications, moments: [notifications.createdAt], days: [notifications.day] },
  { table: feedFeedback, moments: [feedFeedback.createdAt] },
  { table: publications, moments: [publications.publishedAt] },
  { table: xpLedger, moments: [xpLedger.createdAt] },
  {
    table: seasons,
    moments: [seasons.startsAt, seasons.endsAt, seasons.createdAt],
    days: [seasons.firstDay, seasons.lastDay],
  },
  { table: perks, moments: [perks.createdAt] },
  { table: perkRequests, moments: [perkRequests.createdAt, perkRequests.confirmedAt] },
  { table: goals, moments: [goals.createdAt, goals.updatedAt] },
  { table: goalTasks, moments: [goalTasks.createdAt] },
  { table: opportunities, moments: [opportunities.createdAt], days: [opportunities.closingDate] },
  { table: opportunitySaves, moments: [opportunitySaves.createdAt] },
  {
    table: partners,
    moments: [partners.createdAt, partners.updatedAt],
    days: [partners.nextStepDate, partners.renewalDate],
  },
  {
    table: partnerContacts,
    moments: [partnerContacts.createdAt, partnerContacts.updatedAt],
    days: [partnerContacts.lastContactedAt],
  },
  {
    table: partnerContactLogs,
    moments: [partnerContactLogs.createdAt],
    days: [partnerContactLogs.contactDate],
  },
  {
    table: partnerReminders,
    moments: [partnerReminders.createdAt],
    days: [partnerReminders.targetDate],
  },
  { table: partnerRequests, moments: [partnerRequests.createdAt] },
  { table: importRequests, moments: [importRequests.createdAt] },
  {
    table: feedback,
    moments: [feedback.createdAt, feedback.repliedAt, feedback.passedToMaintainersAt],
  },
  { table: feedbackNotifications, moments: [feedbackNotifications.createdAt] },
  {
    table: focusSessions,
    moments: [focusSessions.startedAt, focusSessions.pausedAt, focusSessions.endedAt],
  },
  { table: auditLog, moments: [auditLog.createdAt] },
  { table: onboardingSteps, moments: [onboardingSteps.createdAt] },
  { table: onboardingProgress, moments: [onboardingProgress.createdAt] },
  { table: members, moments: [members.createdAt, members.updatedAt] },
  { table: photos, moments: [photos.createdAt] },
  { table: invitations, moments: [invitations.createdAt] },
  { table: teams, moments: [teams.createdAt, teams.updatedAt] },
  { table: teamMembers, moments: [teamMembers.createdAt] },
  { table: joinRequests, moments: [joinRequests.createdAt, joinRequests.updatedAt] },
  { table: settings, moments: [settings.updatedAt] },
];

/** A column's name in the table's own type, which a change is written by. */
const keyOf = (table: SQLiteTable, column: SQLiteColumn) =>
  Object.entries(getTableColumns(table)).find(([, one]) => one === column)?.[0] ?? '';

/**
 * Lets days pass in a chapter, for the local app's tests (story 3.7): everything the store holds
 * grows older by so many days, moments and days of the calendar alike, so that what the nudges
 * read stands as it would after that time, with every moment still in the past. The store then
 * runs the nudges due by now, as its alarm would have. Nought days moves nothing, and so wakes the
 * store once more: how a test sees that waking twice writes nothing twice.
 */
export function daysPass(tx: Transaction, days: number): void {
  if (days <= 0) return;
  const ago = days * 24 * 60 * 60 * 1000;
  const back = `-${days} days`;
  for (const { table, moments, days: calendar = [] } of aged) {
    // A moment that is null stays null: nothing minus anything is nothing, in SQLite as here.
    const older: Record<string, SQL> = {};
    for (const one of moments) older[keyOf(table, one)] = sql`${one} - ${ago}`;
    for (const one of calendar) older[keyOf(table, one)] = sql`date(${one}, ${back})`;
    tx.update(table).set(older).run();
  }
}
