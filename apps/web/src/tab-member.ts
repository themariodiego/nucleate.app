import { differentMember, memberChanged, refusalOf } from './api';

export interface MemberAnswer<T> {
  memberId: string;
  data: T;
}
export type ReadMember<T> = (
  chapter: string,
  expectedMember: string,
  current: () => boolean,
) => Promise<MemberAnswer<T>>;
type State<T> =
  | { kind: 'checking' }
  | { kind: 'changed' }
  | { kind: 'refused'; error: unknown }
  | { kind: 'ready'; data: T };

/** One authenticated resource in one chapter. A new read function or owner gets a fresh guard. */
export function createTabMember<T>(
  chapter: string,
  member: string,
  read: ReadMember<T>,
  beforeCover?: () => void,
  report?: (error: unknown, current: () => boolean, object?: boolean) => void,
) {
  let state: State<T> = { kind: 'checking' };
  let foreground = false;
  let visit = 0;
  let owner = 0;
  let sameVisit = visitWitness();

  function visitWitness(): () => boolean {
    const current = () => foreground && current === sameVisit;
    return current;
  }
  const listeners = new Set<() => void>();
  const waiting = new Set<() => void>();

  function publish(next: State<T>) {
    if (next.kind !== 'checking' || state.kind !== 'checking') {
      if (state.kind !== 'checking' && next.kind !== 'ready') beforeCover?.();
      state = next;
      for (const listener of listeners) listener();
    }
    for (const waiter of [...waiting]) waiter();
  }
  function accept(answer: MemberAnswer<T>) {
    if (answer.memberId === member) {
      publish({ kind: 'ready', data: answer.data });
      return true;
    }
    owner++;
    sameVisit = visitWitness();
    publish({ kind: 'changed' });
    report?.(differentMember, sameVisit);
    return false;
  }
  function withdraw(error: unknown) {
    visit++;
    // A definitive refusal retires the member’s in-flight writes as well as earlier reads.
    const changed = memberChanged(error);
    if (changed || refusalOf(error) !== 'failed') {
      owner++;
      sameVisit = visitWitness();
    }
    publish(changed ? { kind: 'changed' } : { kind: 'refused', error });
  }
  function deny(error: unknown) {
    withdraw(error);
    const at = visit;
    report?.(error, () => foreground && visit === at);
  }
  async function verify(at: number, current: () => boolean) {
    try {
      const answer = await read(chapter, member, current);
      if (at === visit) accept(answer);
    } catch (error) {
      if (at === visit) deny(error);
    }
  }
  function start(current = sameVisit) {
    if (!foreground) return;
    const at = ++visit;
    publish({ kind: 'checking' });
    void verify(at, current);
  }
  function check() {
    sameVisit = visitWitness();
    start();
  }
  function leave() {
    foreground = false;
    sameVisit = visitWitness();
    visit++;
    publish({ kind: 'checking' });
  }
  function ticket() {
    if (state.kind !== 'ready') return;
    const issued = visit;
    const identity = owner;
    const current = () => issued === visit && owner === identity && state.kind === 'ready';
    return {
      current,
      report(error: unknown) {
        if (current()) report?.(error, current, true);
      },
      update: (answer: MemberAnswer<T>) => current() && accept(answer),
      /** Deliver an outcome in the verified view. A crossed write may need a post-commit read. */
      resume(deliver: (sameVisit: boolean, data: T) => void, refreshOnReturn = false) {
        if (identity === owner && issued !== visit && refreshOnReturn && state.kind !== 'refused')
          check();
        return new Promise<boolean>((resolve, reject) => {
          const finish = () => {
            if (identity === owner && state.kind !== 'ready') return;
            waiting.delete(finish);
            if (identity !== owner || state.kind !== 'ready') {
              resolve(false);
              return;
            }
            try {
              deliver(issued === visit, state.data);
              resolve(true);
            } catch (error) {
              reject(
                error instanceof Error ? error : new Error('Pending work failed', { cause: error }),
              );
            }
          };
          waiting.add(finish);
          finish();
        });
      },
    };
  }
  return {
    // A live refresh can supersede the explicit retry's first read. Await the latest
    // authorization in this visit before allowing the retry to submit a saved change.
    async verifyNow() {
      if (!foreground) return false;
      const original = owner;
      check();
      return new Promise<boolean>((resolve) => {
        const finish = () => {
          if (foreground && original === owner && state.kind === 'checking') return;
          waiting.delete(finish);
          resolve(foreground && original === owner && state.kind === 'ready');
        };
        waiting.add(finish);
        finish();
      });
    },
    snapshot: () => state,
    currentVisit: () => sameVisit,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    check,
    // A live update can arrive while the reader is tabbing to Retry. The recovery is already
    // covered. Keep it in place while a new bound read runs, and retire any superseded reply.
    refreshRefused() {
      if (!foreground || state.kind !== 'refused') return;
      sameVisit = visitWitness();
      void verify(++visit, sameVisit);
    },
    // A write refusal needs a fresh bound read, even when this visit has a cached receipt.
    // Keep the issuing visit alive so it can deliver its local feedback once verified.
    recheck() {
      const current = sameVisit;
      start(() => current());
    },
    deny,
    withdraw,
    ticket,
    enter() {
      foreground = true;
      start();
    },
    leave,
    stop() {
      // Immediate effect replay on this guard still belongs to the same physical visit.
      queueMicrotask(() => {
        if (!foreground) sameVisit = visitWitness();
      });
      // The old route's completions and waiters must never act on the next route.
      foreground = false;
      visit++;
      owner++;
      state = { kind: 'checking' };
      for (const waiter of [...waiting]) waiter();
    },
  };
}
