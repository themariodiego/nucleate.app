import { meSchema, sessionSchema } from '@nucleate/shared';
import { useEffect, useState } from 'react';

/** Why the server did not give what was asked for: nobody is signed in (401), it is not there for this person (404), or it could not be reached or failed. */
export type Refusal = 'signed-out' | 'not-found' | 'failed';

class Refused extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusal);
  }
}

/** Why something that was asked of the server with `ask` did not come: a `Refusal`, whatever went wrong. */
export const refusalOf = (error: unknown): Refusal =>
  error instanceof Refused ? error.refusal : 'failed';

/** Asks the server one thing, and turns every answer but a good one into a `Refusal`. */
export async function ask(path: string, method = 'GET'): Promise<Response> {
  const response = await fetch(path, { method }).catch(() => undefined);
  if (response?.ok) return response;
  const refusals: Record<number, Refusal> = { 401: 'signed-out', 404: 'not-found' };
  throw new Refused(refusals[response?.status ?? 0] ?? 'failed');
}

/**
 * The one way the web app talks to its server. Each answer is checked against the schema in
 * `packages/shared` that its route is typed by, so the two cannot drift apart unseen.
 */
export const api = {
  /** The chapters the signed-in person belongs to. */
  session: async () => sessionSchema.parse(await (await ask('/api/session')).json()),
  /** Who the signed-in person is in a chapter, named as it is in the address. */
  me: async (chapter: string) => meSchema.parse(await (await ask(`/api/c/${chapter}/me`)).json()),
  signOut: async () => {
    await ask('/api/session', 'DELETE');
  },
};

type Answer<T> =
  { state: 'loading' } | { state: 'ready'; data: T } | { state: 'refused'; refusal: Refusal };

/** Asks the server when a screen opens, and again when `retry` is called. `question` is asked as it was first given. */
export function useAnswer<T>(question: () => Promise<T>): Answer<T> & { retry: () => void } {
  const [ask] = useState(() => question);
  const [answer, setAnswer] = useState<Answer<T>>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let wanted = true;
    ask().then(
      (data) => {
        if (wanted) setAnswer({ state: 'ready', data });
      },
      (error: unknown) => {
        if (wanted) setAnswer({ state: 'refused', refusal: refusalOf(error) });
      },
    );
    return () => {
      wanted = false;
    };
  }, [ask, attempt]);
  const retry = () => {
    setAnswer({ state: 'loading' });
    setAttempt(attempt + 1);
  };
  return { ...answer, retry };
}
