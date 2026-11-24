import { isConfirmed, type OwnChapter } from '../directory/memberships';
import type { ChapterStore } from './chapter-store';

/**
 * The two doors to a chapter's store, and the only file that names the stores' binding
 * (`pnpm check:isolation` holds that, and who uses the second door).
 *
 * Wherever the app is deployed, a chapter's store is created in the EU and stays there. The local
 * runtime knows no jurisdictions and refuses to be asked for one, so the local app is not.
 */
function storeNamed(env: Env, chapterId: string): DurableObjectStub<ChapterStore> {
  const stores = env.ENVIRONMENT === 'local' ? env.CHAPTER : env.CHAPTER.jurisdiction('eu');
  return stores.getByName(chapterId);
}

/**
 * A chapter's store, for whoever acts as a member of it: every route under `/api/c/:chapter` and
 * every tool of the connector. It opens for a chapter that the one membership check handed over
 * (`chaptersOf`), and for nothing else: not for an id, and not for a chapter written out by hand.
 * So a route that forgets the check has nothing to open a store with.
 */
export function chapterStore(env: Env, chapter: OwnChapter): DurableObjectStub<ChapterStore> {
  if (!isConfirmed(chapter)) {
    throw new Error('A chapter’s store opens only for a chapter the membership check handed over.');
  }
  return storeNamed(env, chapter.id);
}

/**
 * The five things a store does that no member asks for: it is started, taken back, joined by an
 * invitation, loaded with the demo data, and lists its people for the demo roster. Nothing that a
 * member reads or changes as themselves is on this side.
 */
type WithoutMembership = Pick<
  DurableObjectStub<ChapterStore>,
  'start' | 'abandon' | 'join' | 'loadDemo' | 'listMembers'
>;

/**
 * A chapter's store where there is no member to check, by the chapter's id. Three callers, and
 * each says what bounds it: the one that starts a chapter, with an id it made a moment ago
 * (operator/operator.ts); the one that opens an invitation, with the chapter of the invitation's
 * own row (auth/invitation.ts); and the demo routes, for the demo chapters alone (demo/demo.ts).
 * Nothing else may come this way: `pnpm check:isolation` fails for a fourth, and a new one is a
 * question for the product owner first (docs/ARCHITECTURE.md, section 4).
 */
export function storeWithoutMembership(env: Env, chapterId: string): WithoutMembership {
  return storeNamed(env, chapterId);
}
