import type { MailKind } from '@nucleate/shared';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { openDirectory } from './directory';
import { mailPreferenceIntents } from './schema';

/** A single ordered choice shared by an explicit preference save and an emitted stop token. */
export async function requestMailPreference(
  env: Env,
  chapterId: string,
  userId: string,
  kind: MailKind,
  enabled: boolean,
) {
  const directory = openDirectory(env);
  const scope = and(
    eq(mailPreferenceIntents.chapterId, chapterId),
    eq(mailPreferenceIntents.userId, userId),
    eq(mailPreferenceIntents.kind, kind),
  );
  // Newer choices supersede older ones. Retain at most the current intent per scoped category;
  // a reconciler holding an older snapshot can acknowledge only its own immutable generation.
  const [written] = await directory.batch([
    directory
      .insert(mailPreferenceIntents)
      .values({ chapterId, userId, kind, enabled })
      .returning(),
    directory
      .delete(mailPreferenceIntents)
      .where(
        and(
          scope,
          lt(
            mailPreferenceIntents.id,
            sql`(SELECT max(id) FROM ${mailPreferenceIntents} WHERE ${scope})`,
          ),
        ),
      ),
  ]);
  const [intent] = written;
  if (!intent) throw new Error('The email preference intent was not saved');
  return intent;
}

export async function acknowledgeMailPreference(
  env: Env,
  intent: typeof mailPreferenceIntents.$inferSelect,
) {
  await openDirectory(env)
    .delete(mailPreferenceIntents)
    .where(
      and(
        eq(mailPreferenceIntents.id, intent.id),
        eq(mailPreferenceIntents.chapterId, intent.chapterId),
        eq(mailPreferenceIntents.userId, intent.userId),
        eq(mailPreferenceIntents.kind, intent.kind),
      ),
    );
}

export async function latestMailPreference(
  env: Env,
  chapterId: string,
  userId: string,
  kind: MailKind,
) {
  return openDirectory(env)
    .select()
    .from(mailPreferenceIntents)
    .where(
      and(
        eq(mailPreferenceIntents.chapterId, chapterId),
        eq(mailPreferenceIntents.userId, userId),
        eq(mailPreferenceIntents.kind, kind),
      ),
    )
    .orderBy(desc(mailPreferenceIntents.id))
    .limit(1)
    .get();
}
