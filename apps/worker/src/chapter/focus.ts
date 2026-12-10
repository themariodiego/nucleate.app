import {
  focusAt,
  isRecorded,
  type EndFocus,
  type Focus,
  type FocusSession,
  type StartFocus,
} from '@nucleate/shared/focus';
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { focusSessions, members, publications, tasks } from './schema';
import { creditFocus } from './xp';

// A member's focus sessions (story 7.1). Every function here is handed the member who asks, by
// their id in this chapter, and reads and writes that member's rows alone: a session's id from an
// address is looked for among the asker's own, so somebody else's is not there.

type Row = typeof focusSessions.$inferSelect;

/**
 * What a change answers: the member's focus after it, or, for a change the session's state does
 * not allow, the focus as it stands, so that a page that was behind can show what is true.
 */
export type FocusAnswer = Focus | { refused: Focus };

/** The member's one session that has not ended. */
const current = (memberId: string) =>
  and(eq(focusSessions.memberId, memberId), isNull(focusSessions.endedAt));

/** Where a session stands at a moment, by the one rule. */
export const standing = (
  row: Pick<Row, 'startedAt' | 'pausedAt' | 'pausedMs' | 'minutes'>,
  now: Date,
) =>
  focusAt(
    {
      startedAt: row.startedAt.getTime(),
      pausedAt: row.pausedAt?.getTime() ?? null,
      pausedMs: row.pausedMs,
      minutes: row.minutes,
    },
    now.getTime(),
  );

function told(row: Row, now: Date): FocusSession {
  const { id, label, taskId, minutes } = row;
  return { id, label, taskId, minutes, ...standing(row, now) };
}

/** The tasks a session can be started on: those the member holds in progress, in the board's order. */
const heldBy = (memberId: string) =>
  and(eq(tasks.holderId, memberId), eq(tasks.state, 'in progress'));

/**
 * A member's own focus: their session, if they are in one, the tasks they can start one on, and
 * their last choice to share, which is how the last session they recorded ended. A session under
 * five minutes is no row, so it asks nothing and changes no choice.
 */
export function focusFor(tx: Transaction, memberId: string, now: Date): Focus {
  const row = tx.select().from(focusSessions).where(current(memberId)).get();
  const last = tx
    .select({ shared: focusSessions.shared })
    .from(focusSessions)
    .where(and(eq(focusSessions.memberId, memberId), isNotNull(focusSessions.endedAt)))
    .orderBy(desc(focusSessions.endedAt))
    .limit(1)
    .get();
  const held = tx
    .select({ id: tasks.id, title: tasks.title })
    .from(tasks)
    .where(heldBy(memberId))
    .orderBy(tasks.publishedAt, tasks.id)
    .all();
  const member = tx
    .select({ shown: members.showWorking })
    .from(members)
    .where(eq(members.id, memberId))
    .get();
  return {
    memberId,
    session: row ? told(row, now) : null,
    tasks: held,
    share: last?.shared ?? false,
    // Whoever asks is a member here, as the store has checked: no row never happens, and would
    // be answered with the cautious word.
    shown: member?.shown ?? true,
  };
}

/** What a shared session's id starts with among the chapter's publications, as a draft's starts `draft-`. */
const published = 'session-';

/**
 * Starts a session, unless the member is in one, its id is taken, the task named is not one they
 * hold in progress, or the form told them something else than is true of who sees what they work
 * on (story 7.3). A start that arrives twice, with the id its page made, is the session it started.
 */
export function startFocus(
  tx: Transaction,
  memberId: string,
  { id, label, taskId, minutes, shown }: StartFocus,
  now: Date,
): FocusAnswer {
  const stands = focusFor(tx, memberId, now);
  const refused = () => ({ refused: stands });
  const known = tx.select().from(focusSessions).where(eq(focusSessions.id, id)).get();
  if (known) {
    const again = known.memberId === memberId && known.endedAt === null;
    return again ? stands : refused();
  }
  // An id stays taken by what a session under it published, also once that session went with its
  // member: a session that ended shared there would have nowhere to publish.
  const taken = tx
    .select({ id: publications.id })
    .from(publications)
    .where(eq(publications.id, published + id))
    .get();
  if (taken ?? stands.session) return refused();
  if (shown !== undefined && shown !== stands.shown) return refused();
  const task =
    taskId === null
      ? undefined
      : tx
          .select({ title: tasks.title })
          .from(tasks)
          .where(and(eq(tasks.id, taskId), heldBy(memberId)))
          .get();
  const on = label ?? task?.title;
  if (on === undefined || (taskId !== null && !task)) return refused();
  tx.insert(focusSessions)
    .values({ id, memberId, label: on, taskId, minutes, startedAt: now })
    .run();
  return focusFor(tx, memberId, now);
}

/**
 * Pauses the member's running session, or resumes their paused one. Nothing for an id that is not
 * their session; refused when the session is not in the state the move starts from.
 */
export function moveFocus(
  tx: Transaction,
  memberId: string,
  id: string,
  move: 'pause' | 'resume',
  now: Date,
): FocusAnswer | undefined {
  const row = tx
    .select()
    .from(focusSessions)
    .where(and(current(memberId), eq(focusSessions.id, id)))
    .get();
  if (!row) return undefined;
  const { state } = standing(row, now);
  if (state !== (move === 'pause' ? 'running' : 'paused'))
    return { refused: focusFor(tx, memberId, now) };
  const pausedFor = row.pausedAt ? now.getTime() - row.pausedAt.getTime() : 0;
  tx.update(focusSessions)
    .set(
      move === 'pause'
        ? { pausedAt: now }
        : { pausedAt: null, pausedMs: row.pausedMs + Math.max(0, pausedFor) },
    )
    .where(eq(focusSessions.id, id))
    .run();
  return focusFor(tx, memberId, now);
}

/**
 * Ends the member's session. How long they worked is the time it counted, or, for a session that
 * was stopped after four hours, the member's own answer. Under five minutes it is not recorded:
 * its row goes, and nothing is kept of it. Otherwise it is kept with its member's line on what
 * got done, earns its member what their focus time of the day has come to since their last
 * session (story 8.1, `creditFocus`), and is told to the chapter's feed if they chose so: one
 * publication, with the line as its title and what the session was on as its body. Refused when an answer is missing for a
 * stopped session or given for one that was not stopped, and when a record is missing for a
 * session that is recorded or given for one that is not.
 */
export function endFocus(
  tx: Transaction,
  memberId: string,
  id: string,
  { workedMinutes, record }: EndFocus,
  now: Date,
): FocusAnswer | undefined {
  const row = tx
    .select()
    .from(focusSessions)
    .where(and(current(memberId), eq(focusSessions.id, id)))
    .get();
  if (!row) return undefined;
  const { state, ms } = standing(row, now);
  const workedSeconds = workedMinutes === undefined ? Math.floor(ms / 1000) : workedMinutes * 60;
  if (
    (state === 'stopped') !== (workedMinutes !== undefined) ||
    isRecorded(workedSeconds * 1000) !== (record !== undefined)
  )
    return { refused: focusFor(tx, memberId, now) };
  if (!record) tx.delete(focusSessions).where(eq(focusSessions.id, id)).run();
  else {
    tx.update(focusSessions)
      .set({ endedAt: now, workedSeconds, done: record.done, shared: record.share })
      .where(eq(focusSessions.id, id))
      .run();
    creditFocus(tx, memberId, now);
    if (record.share)
      tx.insert(publications)
        .values({
          id: published + id,
          kind: 'session',
          memberId,
          title: record.done,
          body: row.label,
          publishedAt: now,
        })
        .run();
  }
  return focusFor(tx, memberId, now);
}

/**
 * How long the session behind a publication was worked, in whole minutes: what a shared session
 * shows the chapter of its member's focus time. Nothing for a publication that is no session's,
 * or whose session went with its member.
 */
export function sharedMinutes(tx: Transaction, publicationId: string): number | undefined {
  if (!publicationId.startsWith(published)) return undefined;
  const row = tx
    .select({ workedSeconds: focusSessions.workedSeconds })
    .from(focusSessions)
    .where(
      and(
        eq(focusSessions.id, publicationId.slice(published.length)),
        eq(focusSessions.shared, true),
      ),
    )
    .get();
  return row?.workedSeconds == null ? undefined : Math.floor(row.workedSeconds / 60);
}

/**
 * Lets minutes pass for the member's session, for the local app's browser tests: its start is so
 * much earlier, and its pause too if it is paused, as if the clock had moved on. Whether there was
 * a session to age.
 */
export function sessionMinutesPass(tx: Transaction, memberId: string, minutes: number): boolean {
  const row = tx.select().from(focusSessions).where(current(memberId)).get();
  if (!row) return false;
  const earlier = (at: Date) => new Date(at.getTime() - minutes * 60_000);
  tx.update(focusSessions)
    .set({ startedAt: earlier(row.startedAt), pausedAt: row.pausedAt && earlier(row.pausedAt) })
    .where(eq(focusSessions.id, row.id))
    .run();
  return true;
}
