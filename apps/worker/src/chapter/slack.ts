import { can } from '@nucleate/shared';
import {
  defaultSlackUpdates,
  maskSlackWebhookUrl,
  parseSlackWebhookUrl,
  slackUpdateKinds,
  type SlackAuditAction,
  type SlackConfigChange,
  type SlackConfigResponse,
  type SlackPost,
  type SlackRefused,
  type SlackUpdateKind,
  type SlackUpdates,
} from '@nucleate/shared/slack';
import { and, desc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { auditLog, members, slackConfig, slackPosts } from './schema';

type Actor = typeof members.$inferSelect;

const configRowId = 'chapter';
const recentPostsLimit = 20;
const maxDeliveryAttempts = 5;

function readConfig(tx: Transaction) {
  return tx.select().from(slackConfig).where(eq(slackConfig.id, configRowId)).get();
}

function updatesFrom(row: typeof slackConfig.$inferSelect | undefined): SlackUpdates {
  if (!row) return { ...defaultSlackUpdates };
  return {
    taskPublished: row.taskPublished,
    taskCompleted: row.taskCompleted,
    eventPublished: row.eventPublished,
    playbookPublished: row.playbookPublished,
  };
}

function enabledKindsOf(updates: SlackUpdates): SlackUpdateKind[] {
  return slackUpdateKinds.filter((kind) => updates[kind]);
}

function sameUpdates(a: SlackUpdates, b: SlackUpdates): boolean {
  return slackUpdateKinds.every((kind) => a[kind] === b[kind]);
}

function formatPost(row: typeof slackPosts.$inferSelect): SlackPost {
  return {
    id: row.id,
    kind: row.kind,
    text: row.text,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
  };
}

/** Reads recent chapter Slack posts (newest first). Never exposes webhook URLs or private data. */
export function recentSlackPosts(tx: Transaction): SlackPost[] {
  return tx
    .select()
    .from(slackPosts)
    .orderBy(desc(slackPosts.createdAt), desc(sql`${slackPosts}.rowid`))
    .limit(recentPostsLimit)
    .all()
    .map(formatPost);
}

/**
 * Reads the chapter's Slack configuration for an active lead.
 * Returns only a masked webhook hint (`webhookHint`), never the stored secret webhook URL.
 */
export function slackConfigFor(tx: Transaction, actor: Actor): SlackConfigResponse | undefined {
  if (!can(actor, 'manage-slack')) return undefined;
  const row = readConfig(tx);
  const webhookUrl = row?.webhookUrl ?? null;
  return {
    memberId: actor.id,
    hasWebhook: Boolean(webhookUrl),
    webhookHint: webhookUrl ? maskSlackWebhookUrl(webhookUrl) : null,
    updates: updatesFrom(row),
    updatedAt: row ? row.updatedAt.toISOString() : null,
    recentPosts: recentSlackPosts(tx),
  };
}

/**
 * Updates the chapter's Slack webhook address and/or public update toggles for an active lead.
 * Records a secret-free audit entry in `audit_log` whenever the configuration changes.
 * Disconnecting (`webhookUrl: null`) clears any still-queued unsent posts.
 */
export function saveSlackConfig(
  tx: Transaction,
  actor: Actor,
  input: Omit<SlackConfigChange, 'expectedMember'>,
  now: Date,
): SlackConfigResponse | undefined {
  if (!can(actor, 'manage-slack')) return undefined;
  const before = readConfig(tx);
  const beforeUrl = before?.webhookUrl ?? null;
  const beforeUpdates = updatesFrom(before);

  let nextUrl = beforeUrl;
  if (input.webhookUrl === null) {
    nextUrl = null;
  } else if (typeof input.webhookUrl === 'string') {
    const canonical = parseSlackWebhookUrl(input.webhookUrl);
    if (!canonical) return undefined;
    nextUrl = canonical;
  }
  const nextUpdates = input.updates ? { ...input.updates } : beforeUpdates;

  const urlChanged = nextUrl !== beforeUrl;
  const togglesChanged = !sameUpdates(nextUpdates, beforeUpdates);
  if (urlChanged || togglesChanged || !before) {
    tx.insert(slackConfig)
      .values({
        id: configRowId,
        webhookUrl: nextUrl,
        ...nextUpdates,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: slackConfig.id,
        set: {
          webhookUrl: nextUrl,
          ...nextUpdates,
          updatedAt: now,
        },
      })
      .run();
    if (nextUrl === null) {
      // Nothing queued before disconnect should ever be sent later.
      tx.delete(slackPosts).where(eq(slackPosts.status, 'queued')).run();
    }
    if (urlChanged || togglesChanged) {
      const slackAction: SlackAuditAction =
        !beforeUrl && nextUrl ? 'connected' : beforeUrl && !nextUrl ? 'disconnected' : 'updated';
      tx.insert(auditLog)
        .values({
          id: crypto.randomUUID(),
          memberId: actor.id,
          kind: 'slack-changed',
          // Never log the secret webhook URL in audit history.
          detail: { slackAction, updates: enabledKindsOf(nextUpdates) },
          createdAt: now,
        })
        .run();
    }
  }
  return slackConfigFor(tx, actor);
}

/**
 * Enqueues a strictly allowlisted public chapter update to Slack inside the active transaction.
 * Private chapter domains (1:1s, goals, partners, feedback, focus sessions) never call this.
 */
export function enqueueSlackUpdate(
  tx: Transaction,
  kind: SlackUpdateKind,
  text: string,
  now: Date,
): boolean {
  const config = readConfig(tx);
  if (!config?.webhookUrl || !config[kind]) return false;
  tx.insert(slackPosts)
    .values({
      id: crypto.randomUUID(),
      kind,
      text,
      status: 'queued',
      attempts: 0,
      retryAt: null,
      deliveredAt: null,
      createdAt: now,
    })
    .run();
  return true;
}

/** Enqueues a lead-initiated test message if a webhook is configured. */
export function enqueueSlackTest(
  tx: Transaction,
  actor: Actor,
  chapterName: string,
  now: Date,
): { post: SlackPost } | SlackRefused | undefined {
  if (!can(actor, 'manage-slack')) return undefined;
  const config = readConfig(tx);
  if (!config?.webhookUrl) return { refused: 'noWebhook' };
  const row = tx
    .insert(slackPosts)
    .values({
      id: crypto.randomUUID(),
      kind: 'test',
      text: `Test message from ${chapterName} on nucleate.app — Slack updates are connected.`,
      status: 'queued',
      attempts: 0,
      retryAt: null,
      deliveredAt: null,
      createdAt: now,
    })
    .returning()
    .get();
  return { post: formatPost(row) };
}

/** Reads the next eligible queued Slack post together with the chapter's saved webhook URL. */
export function pendingSlackPost(tx: Transaction, now: Date) {
  const post = tx
    .select()
    .from(slackPosts)
    .where(
      and(
        eq(slackPosts.status, 'queued'),
        or(isNull(slackPosts.retryAt), lte(slackPosts.retryAt, now)),
      ),
    )
    .orderBy(sql`coalesce(${slackPosts.retryAt}, ${slackPosts.createdAt})`, slackPosts.id)
    .limit(1)
    .get();
  if (!post) return undefined;
  const config = readConfig(tx);
  return { post, webhookUrl: config?.webhookUrl ?? null };
}

/** Marks a queued Slack post as delivered. */
export function markSlackDelivered(tx: Transaction, id: string, attempts: number, now: Date) {
  tx.update(slackPosts)
    .set({ status: 'delivered', attempts: attempts + 1, retryAt: null, deliveredAt: now })
    .where(eq(slackPosts.id, id))
    .run();
}

/** Marks a queued Slack post for retry or terminal failure once attempts are exhausted. */
export function markSlackOutcomeFailed(
  tx: Transaction,
  id: string,
  attempts: number,
  retryable: boolean,
  now: Date,
) {
  const nextAttempts = attempts + 1;
  if (retryable && nextAttempts < maxDeliveryAttempts) {
    tx.update(slackPosts)
      .set({ attempts: nextAttempts, retryAt: new Date(now.getTime() + 60_000) })
      .where(eq(slackPosts.id, id))
      .run();
    return;
  }
  tx.update(slackPosts)
    .set({ status: 'failed', attempts: nextAttempts, retryAt: null })
    .where(eq(slackPosts.id, id))
    .run();
}

/** Reads one Slack post by id after delivery. */
export function slackPostById(tx: Transaction, id: string): SlackPost | undefined {
  const row = tx.select().from(slackPosts).where(eq(slackPosts.id, id)).get();
  return row ? formatPost(row) : undefined;
}
