import {
  onboardingXp,
  type ChecklistChange,
  type OnboardingReport,
  type Onboarding,
  type StepKind,
} from '@nucleate/shared';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { onboardingProgress as progress, onboardingSteps as steps } from './schema';
import { credit } from './xp';

export function checklist(tx: Transaction, memberId: string): Onboarding {
  const { id, title, kind, playbookId } = steps;
  return tx
    .select({ id, title, kind, playbookId, mark: progress.createdAt })
    .from(steps)
    .leftJoin(progress, and(eq(progress.stepId, id), eq(progress.memberId, memberId)))
    .where(eq(steps.enabled, true))
    .orderBy(steps.position)
    .all()
    .map(({ mark, ...step }) => ({ ...step, done: mark !== null }));
}

/** The action, its check mark and any resulting ledger entry share one chapter transaction. */
export function stepDone(
  tx: Transaction,
  memberId: string,
  kind: Exclude<StepKind, 'custom'>,
  now: Date,
  guide?: string,
  creditedAt = now,
) {
  const where = and(
    eq(steps.kind, kind),
    guide === undefined ? undefined : eq(steps.playbookId, guide),
  );
  const matching = tx.select({ id: steps.id }).from(steps).where(where).all();
  if (!matching.length) return false;
  return mark(tx, memberId, matching, now, creditedAt);
}

/** Restore the original progress time if an earlier read or a later renewal already marked it. */
export function reconcileConnection(tx: Transaction, memberId: string, at: Date, now: Date) {
  if (stepDone(tx, memberId, 'claude', at, undefined, now)) return true;
  const connectorSteps = tx.select({ id: steps.id }).from(steps).where(eq(steps.kind, 'claude'));
  tx.update(progress)
    .set({ createdAt: at })
    .where(
      and(
        eq(progress.memberId, memberId),
        inArray(progress.stepId, connectorSteps),
        gt(progress.createdAt, at),
      ),
    )
    .run();
  return false;
}

function mark(
  tx: Transaction,
  memberId: string,
  matching: { id: string }[],
  now: Date,
  creditedAt = now,
) {
  const marked = tx
    .insert(progress)
    .values(matching.map(({ id }) => ({ memberId, stepId: id, createdAt: now })))
    .onConflictDoNothing()
    .returning()
    .all();
  if (!marked.length) return false;
  const active = checklist(tx, memberId);
  if (active.length && active.every((step) => step.done)) {
    credit(tx, { memberId, kind: 'onboarding', taskId: null, amount: onboardingXp }, creditedAt);
  }
  return true;
}

export function tickCustom(tx: Transaction, memberId: string, id: string, now: Date) {
  const available = and(eq(steps.id, id), eq(steps.kind, 'custom'), eq(steps.enabled, true));
  const step = tx.select({ id: steps.id }).from(steps).where(available).get();
  if (!step) return false;
  mark(tx, memberId, [step], now);
  return true;
}

const configuration = (tx: Transaction) =>
  tx
    .select({
      id: steps.id,
      title: steps.title,
      enabled: steps.enabled,
      position: steps.position,
    })
    .from(steps)
    .orderBy(steps.position)
    .all();

function changeSteps(tx: Transaction, change: ChecklistChange, now: Date) {
  const order = configuration(tx);
  if (change.kind === 'add') {
    // A retry with the same id has already added this step.
    tx.insert(steps)
      .values({
        id: change.id,
        title: change.title,
        position: (order.at(-1)?.position ?? -1) + 1,
        createdAt: now,
      })
      .onConflictDoNothing()
      .run();
    return true;
  }
  const step = order.find(({ id }) => id === change.id);
  if (!step) return false;
  if (change.kind === 'include') {
    tx.update(steps).set({ enabled: change.enabled }).where(eq(steps.id, step.id)).run();
    return true;
  }
  if (step.id === change.before) return false;
  const sorted = order.filter(({ id }) => id !== step.id);
  const target = sorted.findIndex(({ id }) => id === change.before);
  if (target < 0) return false;
  sorted.splice(target, 0, step);
  sorted.forEach(({ id, position }, next) => {
    if (next !== position) tx.update(steps).set({ position: next }).where(eq(steps.id, id)).run();
  });
  return true;
}

const day = 86_400_000;

export function manageOnboarding(
  tx: Transaction,
  now: Date,
  change?: ChecklistChange,
): OnboardingReport | 'missing' {
  if (change && !changeSteps(tx, change, now)) return 'missing';
  const configured = configuration(tx);
  const total = configured.filter((step) => step.enabled).length;
  const rows = tx.all<{
    id: string;
    name: string;
    joined: number;
    done: number;
    last: number;
    awarded: number;
  }>(sql`
    SELECT m.id, m.name, m.created_at AS joined, count(s.id) AS done,
      coalesce(max(CASE WHEN s.id IS NOT NULL THEN p.created_at END), m.created_at) AS last,
      EXISTS(SELECT 1 FROM xp_ledger x WHERE x.member_id = m.id AND x.kind = 'onboarding') AS awarded
    FROM members m LEFT JOIN onboarding_progress p ON p.member_id = m.id
    LEFT JOIN onboarding_steps s ON s.id = p.step_id AND s.enabled = 1
    WHERE m.status = 'active' GROUP BY m.id ORDER BY m.name COLLATE NOCASE, m.id
  `);
  const people = rows.map(({ id, name, joined, last, done, awarded }) => {
    if (change?.kind === 'include' && total > 0 && done === total && !awarded)
      credit(tx, { memberId: id, amount: onboardingXp, kind: 'onboarding', taskId: null }, now);
    const stuck = !awarded && done < total && now.getTime() - Math.max(joined, last) > 14 * day;
    const days = Math.max(0, Math.floor((now.getTime() - joined) / day));
    return { id, name, done, days, stuck };
  });
  people.sort((a, b) => Number(b.stuck) - Number(a.stuck) || b.days - a.days);
  return { steps: configured.map(({ id, title, enabled }) => ({ id, title, enabled })), people };
}
