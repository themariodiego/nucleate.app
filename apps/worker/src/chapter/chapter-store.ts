import type { ChapterContents, Me } from '@nucleate/shared';
import { DurableObject } from 'cloudflare:workers';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import migrations from '../../migrations/chapter/migrations';
import { invitations, members, onboardingSteps, playbooks, tasks } from './schema';
import { startingRows } from './starting-content';

const open = (storage: DurableObjectStorage) => drizzle(storage, { casing: 'snake_case' });
type Transaction = Parameters<Parameters<ReturnType<typeof open>['transaction']>[0]>[0];

function writeStartingContent(tx: Transaction, rows: ReturnType<typeof startingRows>): void {
  tx.insert(playbooks).values(rows.playbooks).run();
  tx.insert(onboardingSteps).values(rows.onboardingSteps).run();
  tx.insert(tasks).values(rows.tasks).run();
}

/** Whether a store has been started: it holds a playbook, a member or an invitation. */
const holdsAnything = (tx: Transaction) =>
  [playbooks, members, invitations].some((table) => tx.select().from(table).get());

function empty(tx: Transaction): void {
  for (const table of [members, invitations, playbooks, onboardingSteps, tasks]) {
    tx.delete(table).run();
  }
}

/** One chapter's data and its open browser tabs. Code running for another chapter holds no handle to it. */
export class ChapterStore extends DurableObject<Env> {
  readonly #db;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#db = open(ctx.storage);
    // The runtime answers heartbeats itself, so they never wake a sleeping chapter.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    // Nothing is served until the schema is current.
    void ctx.blockConcurrencyWhile(() => migrate(this.#db, migrations));
  }

  /**
   * Starts the chapter: what every chapter starts with, and its first lead invited. Once only: a
   * chapter that holds a playbook, a member or an invitation is not started again and answers
   * nothing, so whoever starts chapters can never write into one that exists. The answer names
   * this start: it is what `abandon` asks for.
   */
  start(lead: string, now: Date): string | undefined {
    return this.#db.transaction((tx) => {
      if (holdsAnything(tx)) return undefined;
      writeStartingContent(tx, startingRows(now));
      const first = { id: crypto.randomUUID(), email: lead, role: 'lead' as const, createdAt: now };
      tx.insert(invitations).values(first).run();
      return first.id;
    });
  }

  /**
   * Takes back a start that did not come to exist in the directory, named as `start` answered it.
   * It empties the store only while that start's invitation is the one thing anybody has added:
   * nobody has joined and nobody else is invited. So it cannot empty a chapter that is waiting
   * for its lead for a caller who did not start it.
   */
  abandon(start: string): boolean {
    return this.#db.transaction((tx) => {
      const [waiting, ...others] = tx.select().from(invitations).all();
      if (waiting?.id !== start || others.length > 0 || tx.select().from(members).get())
        return false;
      empty(tx);
      return true;
    });
  }

  /**
   * Makes the person an invitation was for a member, with the role they were invited to. Asked
   * again for somebody who has joined, it changes nothing, and nobody joins without an
   * invitation. Until a member has said their name (story 2.4), they go by their email.
   */
  join({ userId, email }: { userId: string; email: string }, now: Date): boolean {
    return this.#db.transaction((tx) => {
      if (tx.select().from(members).where(eq(members.userId, userId)).get()) return true;
      const invited = tx.delete(invitations).where(eq(invitations.email, email)).returning().get();
      if (!invited) return false;
      const member = { id: crypto.randomUUID(), userId, name: email, role: invited.role };
      tx.insert(members)
        .values({ ...member, createdAt: now })
        .run();
      return true;
    });
  }

  /**
   * Swaps in a demo chapter in one step: its people, and what every chapter starts with, under
   * ids that every reset gives again. This is the demo data's alone. Anywhere but in the local
   * app and the preview it refuses. And it swaps only a store that is a demo chapter's by its own
   * mark: one that holds nothing yet, one of these people, or the demo playbook. Whatever a lead
   * there has added since goes with the rest. Any other store is a chapter that somebody started:
   * it is never emptied, and the answer is false. A statement binds at most 100 values: 20 people.
   */
  loadDemo(people: (typeof members.$inferInsert)[], now: Date): boolean {
    if (!['local', 'preview'].includes(this.env.ENVIRONMENT ?? '')) {
      throw new Error('Demo data is for the local app and the preview only.');
    }
    return this.#db.transaction((tx) => {
      const rows = startingRows(now, (kind, at) => `demo-${kind}-${at + 1}`);
      const ofTheDemo = (member: { userId: string }) =>
        people.some(({ userId }) => userId === member.userId);
      const demoPlaybook = inArray(
        playbooks.id,
        rows.playbooks.map(({ id }) => id),
      );
      const itsMark =
        !holdsAnything(tx) ||
        tx.select().from(members).all().some(ofTheDemo) ||
        tx.select().from(playbooks).where(demoPlaybook).get();
      if (!itsMark) return false;
      empty(tx);
      writeStartingContent(tx, rows);
      if (people.length > 0) tx.insert(members).values(people).run();
      return true;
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

  /** What the chapter holds, for one of its members, and nothing for anybody else. */
  contentsFor(userId: string): ChapterContents | undefined {
    if (!this.memberOf(userId)) return undefined;
    const db = this.#db;
    const steps = db.select({ title: onboardingSteps.title }).from(onboardingSteps);
    const { title, example } = tasks;
    return {
      playbooks: db
        .select({ title: playbooks.title })
        .from(playbooks)
        .orderBy(playbooks.title)
        .all(),
      onboardingSteps: steps.orderBy(onboardingSteps.position).all(),
      tasks: db.select({ title, example }).from(tasks).orderBy(tasks.createdAt, title).all(),
    };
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
 * The one way to reach a chapter's store. Pass only a chapter id that the directory has confirmed
 * for the person who asks. Two callers have no member to confirm yet, and each says what bounds
 * it: the one that starts a chapter, with an id it made a moment ago (operator/operator.ts), and
 * the one that opens an invitation, with the chapter of the invitation's own row
 * (auth/invitation.ts). The demo routes are the third (demo/demo.ts).
 * Wherever the app is deployed, a chapter's store is created in the EU and stays there. The local
 * runtime knows no jurisdictions and refuses to be asked for one, so the local app is not.
 */
export function chapterStore(env: Env, chapterId: string): DurableObjectStub<ChapterStore> {
  const stores = env.ENVIRONMENT === 'local' ? env.CHAPTER : env.CHAPTER.jurisdiction('eu');
  return stores.getByName(chapterId);
}
