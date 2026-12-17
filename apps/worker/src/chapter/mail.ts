import {
  type MailKind,
  type MailPreferences,
  type MailMessage,
  type NotificationKind,
} from '@nucleate/shared';
import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { hashOf } from '../auth/session';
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

/**
 * Derives a deterministic 64-hex unsubscribe token per `(chapterId, jobId)` using HMAC-SHA256
 * keyed by `SESSION_SECRET` (with a local/preview fallback when `SESSION_SECRET` is unset).
 * Keeping the token deterministic ensures that retrying a failed or timed-out Resend call sends
 * a byte-identical payload under the same `Idempotency-Key` (avoiding 409 idempotency mismatches)
 * and always stores a matching `mail_receipts.stop_hash`.
 */
async function unsubscribeTokenFor(env: Env, chapterId: string, jobId: string): Promise<string> {
  const configured = env.SESSION_SECRET?.trim();
  const secret =
    configured && configured.length > 0
      ? configured
      : env.ENVIRONMENT === 'production'
        ? undefined
        : `dev-unsubscribe:${env.SEED_TOKEN ?? 'local'}`;
  if (!secret) throw new Error('SESSION_SECRET must be set in production.');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`unsubscribe:${chapterId}:${jobId}`),
  );
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

// In local/preview, the directory accepts the email and its receipt in the same transaction so
// losing that reply or waking twice cannot publish the email again. In production, Resend
// receives a byte-identical email per job under a deterministic Idempotency-Key and the receipt
// is recorded on success; transient failures return `'retry'` for the DO alarm's exponential backoff.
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

  const token = await unsubscribeTokenFor(env, chapterId, job.id);
  const stopHash = await hashOf(token);
  const receiptRow = { id: job.id, chapterId, userId, kind: job.kind, stopHash };
  const relativeLink = '/' + chapter.slug + job.path;
  const relativeStop = '/settings/unsubscribe#' + token;
  const origin = mode === 'resend' ? publicOriginOf(env) : '';
  const base = {
    id: job.id,
    idempotencyKey: `chapter-mail:${chapterId}:${job.id}`,
    to: email,
    chapterName: chapter.name,
    summary: job.message.summary,
    link: origin + relativeLink,
    outboxLink: relativeLink,
    unsubscribeLink: origin + relativeStop,
    outboxStop: relativeStop,
    createdAt: now,
  };
  const outbound: OutboundEmail =
    job.kind === 'digest'
      ? { ...base, kind: 'digest', sections: job.message.sections }
      : { ...base, kind: job.kind };

  if (__LOCAL_OR_PREVIEW__ && mode === 'outbox') {
    await directory.batch([
      directory.insert(mailReceipts).values(receiptRow),
      outboxInsertFor(env, outbound),
    ]);
    return 'complete';
  }

  // Single attempt per DO wake: transient 429/5xx/network failures return `'retry'` and let the
  // Durable Object alarm schedule bounded exponential backoff without holding DO concurrency.
  const outcome = await deliverEmail(env, outbound, { maxAttempts: 1 });
  if (!outcome.ok) {
    console.error(reportMailFailure(job.kind, outcome));
    return outcome.retryable ? 'retry' : 'complete';
  }
  await directory.insert(mailReceipts).values(receiptRow).onConflictDoNothing().run();
  return 'complete';
}
