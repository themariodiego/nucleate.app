import { weekDays, weekOf } from '@nucleate/shared';
import {
  milestones,
  streakOf,
  streakSessionMinutes,
  tasksForMilestone,
  type Milestone,
  type Progress,
} from '@nucleate/shared/progress';
import { and, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { focusSessions, xpLedger } from './schema';
import { settingsForWeek } from './settings';
import { xpOf } from './xp';

// A member's own progress (story 8.3): their level's XP, their streak and their milestones. It is
// handed the member who asks and reads their rows alone: no address names a member, so nobody is
// told anybody else's, a lead included. It reads what earlier stories record and keeps nothing of
// its own: the ledger for approved tasks, crewed events and onboarding, the sessions, and the
// playbooks' first versions.

/**
 * Whether the member published the first version of a playbook (story 5.2): the playbook's own
 * row while it is at its first version, or that version as kept once it was revised.
 */
const wroteAPlaybook = (tx: Transaction, memberId: string): boolean =>
  tx.all(sql`
    SELECT 1 FROM playbooks WHERE version = 1 AND json_extract(publication, '$.by') = ${memberId}
    UNION ALL
    SELECT 1 FROM playbook_versions
    WHERE version = 1 AND json_extract(publication, '$.by') = ${memberId}
    LIMIT 1
  `).length > 0;

/**
 * A member's own progress. All the XP they hold, which is what their level is read from. Their
 * streak: the chapter's weeks, as Rank and "My week" count them, in which a task of theirs was
 * approved or a session of theirs of `streakSessionMinutes` or more started, as "My week" puts a
 * session on the day it started. Their milestones, each from the record that earned it.
 */
export function progressFor(tx: Transaction, memberId: string, now: Date): Progress {
  const { timeZone, weekStart } = settingsForWeek(tx);
  const startsAfterMonday = weekDays.indexOf(weekStart);
  const weekOfMoment = (at: Date) => weekOf(at, timeZone, startsAfterMonday).first;
  const awards = tx
    .select({ kind: xpLedger.kind, at: xpLedger.createdAt })
    .from(xpLedger)
    .where(
      and(
        eq(xpLedger.memberId, memberId),
        inArray(xpLedger.kind, ['task-approved', 'event-crew', 'onboarding']),
      ),
    )
    .all();
  const sessions = tx
    .select({ at: focusSessions.startedAt })
    .from(focusSessions)
    .where(
      and(
        eq(focusSessions.memberId, memberId),
        isNotNull(focusSessions.endedAt),
        gte(focusSessions.workedSeconds, streakSessionMinutes * 60),
      ),
    )
    .all();
  const approved = awards.filter(({ kind }) => kind === 'task-approved');
  const weeks = new Set([...approved, ...sessions].map(({ at }) => weekOfMoment(at)));
  const has = (kind: string) => awards.some((award) => award.kind === kind);
  const earned: Record<Milestone, boolean> = {
    'first-task': approved.length > 0,
    'first-event': has('event-crew'),
    onboarding: has('onboarding'),
    'ten-tasks': approved.length >= tasksForMilestone,
    'first-playbook': wroteAPlaybook(tx, memberId),
  };
  return {
    memberId,
    xp: xpOf(tx, memberId),
    tasks: approved.length,
    streak: streakOf(weeks, weekOfMoment(now)),
    milestones: milestones.filter((milestone) => earned[milestone]),
  };
}
