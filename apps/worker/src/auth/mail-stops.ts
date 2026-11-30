import { and, eq } from 'drizzle-orm';
import { chapterStore } from '../chapter/doors';
import { openDirectory } from '../directory/directory';
import type { OwnChapter } from '../directory/memberships';
import { mailPreferenceIntents } from '../directory/schema';
import { acknowledgeMailPreference } from '../directory/mail-preference-intents';

/** Apply ordered choices only through the member-checked door, acknowledging exact generations. */
export async function applyPendingMailStops(env: Env, chapter: OwnChapter, userId: string) {
  const directory = openDirectory(env);
  const pending = await directory
    .select()
    .from(mailPreferenceIntents)
    .where(
      and(
        eq(mailPreferenceIntents.chapterId, chapter.id),
        eq(mailPreferenceIntents.userId, userId),
      ),
    )
    .orderBy(mailPreferenceIntents.id);
  for (const intent of pending) {
    const saved = await chapterStore(env, chapter).applyMailPreference(
      userId,
      intent.kind,
      intent.enabled,
      intent.id,
    );
    if (saved) await acknowledgeMailPreference(env, intent);
  }
}
