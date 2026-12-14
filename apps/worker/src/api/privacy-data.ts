import {
  chapterContentExportSchema,
  chapterExportFilename,
  memberExportFilename,
  type DeleteAccountRefused,
  type DeleteAccountResult,
  type MemberDataExport,
} from '@nucleate/shared/privacy-data';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { endAllSessions } from '../auth/session';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import { connectorStatusOf, endApprovals } from '../connector/consent';
import { openDirectory } from '../directory/directory';
import {
  loginTokens,
  mailPreferenceIntents,
  mailReceipts,
  memberships,
  outbox,
  sessions,
  users,
} from '../directory/schema';
import type { InChapter } from './api';

/**
 * Member data portability, self-service account deletion, and lead chapter content export
 * (story 12.4; R28, NF2). Mounted under `/api/c/:chapter`, behind `fromOwnPage` CSRF (on non-GET),
 * `signedIn`, and `inChapter` membership verification.
 */
export const privacyData = new Hono<InChapter>()
  .get('/me/export', async (c) => {
    const { id, slug, name } = c.var.chapter;
    const store = chapterStore(c.env, c.var.chapter);
    const chapterData = await store.exportMyData(
      c.var.userId,
      { id, slug, name },
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    if (chapterData === 'member-changed') return c.body(null, 412);
    if (!chapterData) return c.notFound();

    const directory = openDirectory(c.env);
    const user = await directory
      .select({ email: users.email, createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, c.var.userId))
      .get();
    const { origin } = new URL(c.req.url);
    const connector = await connectorStatusOf(c.env, origin, c.var.userId, id);

    const payload: MemberDataExport = {
      ...chapterData,
      account: {
        email: user?.email ?? null,
        createdAt: user ? user.createdAt.toISOString() : null,
      },
      connector,
    };

    const filename = memberExportFilename(slug);
    return c.body(JSON.stringify(payload, null, 2), 200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
  })
  .delete('/me', async (c) => {
    const { id: chapterId } = c.var.chapter;
    const userId = c.var.userId;
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.deleteMyAccount(
      userId,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    if (!answer) return c.notFound();
    if ('refused' in answer) {
      if (answer.refused === 'identity') return c.body(null, 412);
      return c.json<DeleteAccountRefused>({ refused: 'lastLead' }, 409);
    }

    const { origin } = new URL(c.req.url);
    await endApprovals(c.env, origin, { userId, chapterId });

    const directory = openDirectory(c.env);
    const userRow = await directory
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .get();

    await directory.batch([
      directory
        .delete(memberships)
        .where(and(eq(memberships.userId, userId), eq(memberships.chapterId, chapterId))),
      directory
        .delete(mailReceipts)
        .where(and(eq(mailReceipts.userId, userId), eq(mailReceipts.chapterId, chapterId))),
      directory
        .delete(mailPreferenceIntents)
        .where(
          and(
            eq(mailPreferenceIntents.userId, userId),
            eq(mailPreferenceIntents.chapterId, chapterId),
          ),
        ),
    ]);

    await endAllSessions(c, userId);

    const remaining = await directory
      .select({ chapterId: memberships.chapterId })
      .from(memberships)
      .where(eq(memberships.userId, userId))
      .all();

    if (remaining.length === 0) {
      const emailToScrub = userRow?.email ?? answer.oldEmail;
      await directory.batch([
        directory.delete(loginTokens).where(eq(loginTokens.userId, userId)),
        directory.delete(sessions).where(eq(sessions.userId, userId)),
        directory.delete(mailReceipts).where(eq(mailReceipts.userId, userId)),
        directory.delete(mailPreferenceIntents).where(eq(mailPreferenceIntents.userId, userId)),
        ...(emailToScrub ? [directory.delete(outbox).where(eq(outbox.to, emailToScrub))] : []),
        directory.delete(users).where(eq(users.id, userId)),
      ]);
    }

    return c.json<DeleteAccountResult>({
      deleted: true,
      remainingChapters: remaining.length,
    });
  })
  .get('/export', async (c) => {
    const { id, slug, name } = c.var.chapter;
    const store = chapterStore(c.env, c.var.chapter);
    const exported = await store.exportChapterData(
      c.var.userId,
      { id, slug, name },
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    if (exported === 'member-changed') return c.body(null, 412);
    if (exported === 'forbidden') return c.body(null, 403);
    if (!exported) return c.notFound();

    const validated = chapterContentExportSchema.parse(exported);
    const filename = chapterExportFilename(slug);
    return c.body(JSON.stringify(validated, null, 2), 200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
  });
