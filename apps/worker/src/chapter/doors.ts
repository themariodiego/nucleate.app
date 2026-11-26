import { isConfirmed, type OwnChapter } from '../directory/memberships';
import type { ChapterStore } from './chapter-store';

type Store = DurableObjectStub<ChapterStore>;
/** What a store does that no member asks for: the methods of the second door. */
type ForNobody = 'start' | 'abandon' | 'join' | 'loadDemo' | 'listMembers';
const forNobody: ReadonlySet<unknown> = new Set<ForNobody>([
  'start',
  'abandon',
  'join',
  'loadDemo',
  'listMembers',
]);

/**
 * The two doors to a chapter's store, and the only file that names the stores' binding. The
 * runtime offers a way round both, its loopback bindings (`ctx.exports.ChapterStore`), which no
 * file of the Worker names. `pnpm check:isolation` holds all of that, and who uses the second door.
 *
 * Wherever the app is deployed, a chapter's store is created in the EU and stays there. The local
 * runtime knows no jurisdictions and refuses to be asked for one, so the local app is not.
 */
function storeNamed(env: Env, chapterId: string): Store {
  const stores = env.ENVIRONMENT === 'local' ? env.CHAPTER : env.CHAPTER.jurisdiction('eu');
  return stores.getByName(chapterId);
}

/**
 * A chapter's store, for whoever acts as a member of it: every route under `/api/c/:chapter` and
 * every tool of the connector. It opens for a chapter that the one membership check handed over
 * (`chaptersOf`), and for nothing else: not for an id, and not for a chapter written out by hand.
 * So a route that forgets the check has nothing to open a store with.
 *
 * What it hands over is the store without the five things of the second door: those are for a
 * store with no member to check, and are not there to be called from a member's side.
 */
export function chapterStore(env: Env, chapter: OwnChapter): Omit<Store, ForNobody> {
  if (!isConfirmed(chapter)) {
    throw new Error('A chapter’s store opens only for a chapter the membership check handed over.');
  }
  return new Proxy(storeNamed(env, chapter.id), {
    get: (store, method): unknown => {
      if (forNobody.has(method)) return undefined;
      // The stub's own `fetch`, which takes a tab's websocket, is called on the stub itself: it
      // takes no other `this`. Every other method is the store's, reached by the stub's own proxy,
      // which binds nothing (a `bind` would be sent to the store as a method of that name).
      if (method === 'fetch') return (request: Request) => store.fetch(request);
      return Reflect.get(store, method);
    },
  });
}

/**
 * The header in which the route for a chapter's open tabs (`api/live.ts`) names the member whose
 * tab asks for a socket, to the store's `fetch`, which takes a request and no asker of its own.
 * The route makes that request itself, after the membership check, and the browser's own headers
 * are not in it: so the name is the session's, never a tab's claim.
 */
export const askerHeader = 'X-Nucleate-Member';

/**
 * A chapter's store where there is no member to check, by the chapter's id. Three callers, and
 * each says what bounds it: the one that starts a chapter, with an id it made a moment ago
 * (operator/operator.ts); the one that opens an invitation, with the chapter of the invitation's
 * own row (auth/invitation.ts); and the demo routes, for the demo chapters alone (demo/demo.ts).
 * Nothing else may come this way: `pnpm check:isolation` fails for a fourth, and a new one is a
 * question for the product owner first (docs/ARCHITECTURE.md, section 4).
 *
 * What it hands over is not the store but five things a store does that no member asks for, and
 * nothing else is there to be called, whatever a caller's types say: it is started, taken back,
 * joined by an invitation, loaded with the demo data, and lists a demo chapter's people for the
 * demo roster.
 */
export function storeWithoutMembership(env: Env, chapterId: string): Pick<Store, ForNobody> {
  const store = storeNamed(env, chapterId);
  return {
    start: (...asked) => store.start(...asked),
    abandon: (...asked) => store.abandon(...asked),
    join: (...asked) => store.join(...asked),
    loadDemo: (...asked) => store.loadDemo(...asked),
    listMembers: (...asked) => store.listMembers(...asked),
  };
}
