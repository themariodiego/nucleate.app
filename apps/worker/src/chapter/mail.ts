import {
  type MailKind,
  type MailPreferences,
  type MailMessage,
  type NotificationKind,
} from '@nucleate/shared';
import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { hashOf, newId } from '../auth/session';
import { mailTakes } from '../auth/outbox';
import { openDirectory } from '../directory/directory';
import { chaptersOf } from '../directory/memberships';
import { mailReceipts } from '../directory/schema';
import { latestMailPreference } from '../directory/mail-preference-intents';
import {
  deliverEmail,
  mailModeOf,
  outboxInsertFor,
  publicOriginOf,
  reportMailFailure,
  type OutboundEmail,
} from '../mail/deliver';
import type { Transaction } from './chapter-store';
import {
  digestSchedule,
  mailOff,
  mailQueue,
  mailPreferenceRevisions,
  members,
  tasks,
} from './schema';

export function preferences(tx: Transaction, memberId: string): MailPreferences {
  const result = { mention: true, review: true, digest: true };
  for (const { kind } of tx.select().from(mailOff).where(eq(mailOff.memberId, memberId)).all())
    result[kind] = false;
  return result;
}
export function setPreference(tx: Transaction, memberId: string, kind: MailKind, enabled: boolean) {
  if (enabled)
    tx.delete(mailOff)
      .where(and(eq(mailOff.memberId, memberId), eq(mailOff.kind, kind)))
      .run();
  else {
    if (kind === 'digest')
      tx.delete(digestSchedule).where(eq(digestSchedule.memberId, memberId)).run();
    tx.insert(mailOff).values({ memberId, kind }).onConflictDoNothing().run();
    tx.delete(mailQueue)
      .where(and(eq(mailQueue.memberId, memberId), eq(mailQueue.kind, kind)))
      .run();
  }
}

export function queueNotice(
  tx: Transaction,
  notice: {
    id: string;
    kind: NotificationKind;
    memberId: string;
    byId: string;
    taskId: string;
    createdAt: Date;
  },
) {
  const { kind, memberId, byId, taskId, createdAt, id } = notice;
  if (kind !== 'mentioned' && kind !== 'approved' && kind !== 'sent-back') return;
  const category = kind === 'mentioned' ? 'mention' : 'review';
  const active = tx
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.id, memberId), eq(members.status, 'active')))
    .get();
  if (!active || !preferences(tx, memberId)[category]) return;
  const task = tx.select({ title: tasks.title }).from(tasks).where(eq(tasks.id, taskId)).get();
  const by = tx.select({ name: members.name }).from(members).where(eq(members.id, byId)).get();
  if (!task || !by) return;
  const verb = {
    mentioned: 'mentioned you on',
    approved: 'approved',
    'sent-back': 'asked for changes to',
  }[kind];
  const message: MailMessage = {
    kind: category,
    summary: `${by.name} ${verb} “${task.title}”.`,
    sections: [],
  };
  tx.insert(mailQueue)
    .values({ id, memberId, kind: category, path: '/task/' + taskId, message, createdAt })
    .run();
}

export const pendingMail = (tx: Transaction, now: Date) =>
  tx
    .select({
      job: mailQueue,
      userId: members.userId,
      email: members.email,
      status: members.status,
      preferenceRevision: sql<number>`coalesce((SELECT generation FROM ${mailPreferenceRevisions} WHERE member_id = ${members.id} AND kind = ${mailQueue.kind}), 0)`,
    })
    .from(mailQueue)
    .innerJoin(members, eq(mailQueue.memberId, members.id))
    .where(or(isNull(mailQueue.retryAt), lte(mailQueue.retryAt, now)))
    // A retry takes its new eligibility position instead of reclaiming the front by original age.
    .orderBy(sql`coalesce(${mailQueue.retryAt}, ${mailQueue.createdAt})`, mailQueue.id)
    .limit(1)
    .get();

// In local/preview, the directory accepts the email and its receipt in the same transaction so
// losing that reply or waking twice cannot publish the email again. In production, Resend
// receives the email with a per-job Idempotency-Key and the receipt is recorded on success.
export async function deliver(
  env: Env,
  chapterId: string,
  row: NonNullable<ReturnType<typeof pendingMail>>,
  now: Date,
): Promise<'complete' | 'retry'> {
  const { job, email, userId, status } = row;
  if (status !== 'active' || !email || !mailTakes(env, email)) return 'complete';
  const mode = mailModeOf(env);
  if (mode === 'disabled') return 'complete';
  const chapter = (await chaptersOf(env, userId)).find((c) => c.id === chapterId);
  // Resume changes the chapter first. Until its directory row is restored, keep the active
  // member's job for a later alarm without handing mail to somebody outside the membership gate.
  if (!chapter) return 'retry';
  const directory = openDirectory(env);
  // Resume may have restored membership while its chapter write is still pending or retrying.
  // The durable receipt intent suppresses handoff throughout that reconciliation window.
  const pending = await latestMailPreference(env, chapterId, userId, job.kind);
  if (pending && pending.id > row.preferenceRevision && !pending.enabled) return 'complete';
  if (
    await directory
      .select({ id: mailReceipts.id })
      .from(mailReceipts)
      .where(eq(mailReceipts.id, job.id))
      .get()
  )
    return 'complete';
  const token = newId();
  const stopHash = await hashOf(token);
  const receiptRow = { id: job.id, chapterId, userId, kind: job.kind, stopHash };
  const relativeLink = '/' + chapter.slug + job.path;
  const relativeStop = '/settings/unsubscribe#' + token;

  if (mode === 'outbox') {
    const outbound: OutboundEmail =
      job.kind === 'digest'
        ? {
            kind: 'digest',
            id: job.id,
            to: email,
            chapterName: chapter.name,
            summary: job.message.summary,
            sections: job.message.sections,
            link: relativeLink,
            outboxLink: relativeLink,
            unsubscribeLink: relativeStop,
            outboxStop: relativeStop,
            createdAt: now,
          }
        : {
            kind: job.kind,
            id: job.id,
            to: email,
            chapterName: chapter.name,
            summary: job.message.summary,
            link: relativeLink,
            outboxLink: relativeLink,
            unsubscribeLink: relativeStop,
            outboxStop: relativeStop,
            createdAt: now,
          };
    await directory.batch([
      directory.insert(mailReceipts).values(receiptRow),
      outboxInsertFor(env, outbound),
    ]);
    return 'complete';
  }

  const origin = publicOriginOf(env);
  const absoluteLink = origin + relativeLink;
  const absoluteStop = origin + relativeStop;
  const idempotencyKey = `chapter-mail:${chapterId}:${job.id}`;
  const outbound: OutboundEmail =
    job.kind === 'digest'
      ? {
          kind: 'digest',
          id: job.id,
          idempotencyKey,
          to: email,
          chapterName: chapter.name,
          summary: job.message.summary,
          sections: job.message.sections,
          link: absoluteLink,
          unsubscribeLink: absoluteStop,
          createdAt: now,
        }
      : {
          kind: job.kind,
          id: job.id,
          idempotencyKey,
          to: email,
          chapterName: chapter.name,
          summary: job.message.summary,
          link: absoluteLink,
          unsubscribeLink: absoluteStop,
          createdAt: now,
        };
  const outcome = await deliverEmail(env, outbound);
  if (!outcome.ok) {
    console.error(reportMailFailure(job.kind, outcome));
    return outcome.retryable ? 'retry' : 'complete';
  }
  await directory.insert(mailReceipts).values(receiptRow).onConflictDoNothing().run();
  return 'complete';
}
