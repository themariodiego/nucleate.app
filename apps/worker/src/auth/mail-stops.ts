import { and, eq } from 'drizzle-orm';
import { chapterStore } from '../chapter/doors';
import { openDirectory } from '../directory/directory';
import type { OwnChapter } from '../directory/memberships';
import { mailReceipts } from '../directory/schema';

/** Apply receipt-scoped stops only through the existing member-checked door, retaining failed intents. */
export async function applyPendingMailStops(env: Env, chapter: OwnChapter, userId: string) {
  const directory = openDirectory(env);
  const pending = await directory
    .select()
    .from(mailReceipts)
    .where(
      and(
        eq(mailReceipts.chapterId, chapter.id),
        eq(mailReceipts.userId, userId),
        eq(mailReceipts.stopPending, true),
      ),
    );
  for (const receipt of pending) {
    const saved = await chapterStore(env, chapter).changeMailPreference(
      userId,
      receipt.kind,
      false,
    );
    if (saved)
      await directory
        .update(mailReceipts)
        .set({ stopPending: false })
        .where(eq(mailReceipts.id, receipt.id));
  }
}
