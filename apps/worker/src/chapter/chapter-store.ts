import type { Me } from '@nucleate/shared';
import { DurableObject } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import migrations from '../../migrations/chapter/migrations';
import { members } from './schema';

/** One chapter's data and its open browser tabs. Code running for another chapter holds no handle to it. */
export class ChapterStore extends DurableObject<Env> {
  readonly #db;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#db = drizzle(ctx.storage, { casing: 'snake_case' });
    // The runtime answers heartbeats itself, so they never wake a sleeping chapter.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    // Nothing is served until the schema is current.
    void ctx.blockConcurrencyWhile(() => migrate(this.#db, migrations));
  }

  /** Swaps the whole member list in one transaction. A statement binds at most 100 values: 20 members. */
  replaceMembers(rows: (typeof members.$inferInsert)[]): void {
    this.#db.transaction((tx) => {
      tx.delete(members).run();
      if (rows.length > 0) tx.insert(members).values(rows).run();
    });
  }

  listMembers(): (typeof members.$inferSelect)[] {
    return this.#db.select().from(members).orderBy(members.name).all();
  }

  /** Who this user is in this chapter, if they are in it. */
  memberOf(userId: string): Me['member'] | undefined {
    const { name, role } = members;
    return this.#db.select({ name, role }).from(members).where(eq(members.userId, userId)).get();
  }

  /** Opens a hibernating websocket. No route leads here yet; the one that will checks membership first. */
  override fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response(null, { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Tells every open tab of this chapter that something changed. */
  broadcast(event: string): void {
    for (const socket of this.ctx.getWebSockets()) socket.send(event);
  }
}

/**
 * The one way to reach a chapter's store. Pass only a chapter id that the directory has confirmed.
 * Wherever the app is deployed, a chapter's store is created in the EU and stays there. The local
 * runtime knows no jurisdictions and refuses to be asked for one, so the local app is not.
 */
export function chapterStore(env: Env, chapterId: string): DurableObjectStub<ChapterStore> {
  const stores = env.ENVIRONMENT === 'local' ? env.CHAPTER : env.CHAPTER.jurisdiction('eu');
  return stores.getByName(chapterId);
}
