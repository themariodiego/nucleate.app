import { onboardingXp, type Onboarding, type StepKind } from '@nucleate/shared';
import { and, eq } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { onboardingProgress as progress, onboardingSteps as steps } from './schema';
import { credit } from './xp';

export function checklist(tx: Transaction, memberId: string): Onboarding {
  const { id, title, kind, playbookId } = steps;
  return tx
    .select({ id, title, kind, playbookId, mark: progress.createdAt })
    .from(steps)
    .leftJoin(progress, and(eq(progress.stepId, id), eq(progress.memberId, memberId)))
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
) {
  const where = and(
    eq(steps.kind, kind),
    guide === undefined ? undefined : eq(steps.playbookId, guide),
  );
  const matching = tx.select({ id: steps.id }).from(steps).where(where).all();
  if (!matching.length) return false;
  const marked = tx
    .insert(progress)
    .values(matching.map(({ id }) => ({ memberId, stepId: id, createdAt: now })))
    .onConflictDoNothing()
    .returning()
    .all();
  if (marked.length && checklist(tx, memberId).every((step) => step.done)) {
    credit(tx, { memberId, kind: 'onboarding', taskId: null, amount: onboardingXp }, now);
  }
  return marked.length > 0;
}
