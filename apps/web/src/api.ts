import {
  consentAnswerSchema,
  consentSchema,
  invitationOpenedSchema,
  inviteRefusedSchema,
  meSchema,
  pendingInvitationsSchema,
  sessionSchema,
  type ConsentDecision,
  type Invite,
} from '@nucleate/shared';
import { useEffect, useState } from 'react';

/** Why the server did not give what was asked for: nobody is signed in (401), it is not for this person's role (403), it is not there for this person (404), what was sent cannot be used (400), or it could not be reached or failed. */
export type Refusal = 'signed-out' | 'not-allowed' | 'not-found' | 'unusable' | 'failed';

class Refused extends Error {
  constructor(
    readonly refusal: Refusal,
    /** What the server said, where it said why. */
    readonly said?: Response,
  ) {
    super(refusal);
  }
}

/** Why something that was asked of the server with `ask` did not come: a `Refusal`, whatever went wrong. */
export const refusalOf = (error: unknown): Refusal =>
  error instanceof Refused ? error.refusal : 'failed';

/** Asks the server one thing, sending `body` along as JSON if there is one, and turns every answer but a good one into a `Refusal`. */
export async function ask(path: string, method = 'GET', body?: unknown): Promise<Response> {
  const sent = body !== undefined && {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
  const response = await fetch(path, { method, ...sent }).catch(() => undefined);
  if (response?.ok) return response;
  const refusals: Record<number, Refusal> = {
    400: 'unusable',
    401: 'signed-out',
    403: 'not-allowed',
    404: 'not-found',
  };
  throw new Refused(refusals[response?.status ?? 0] ?? 'failed', response);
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
  /** Asks for a sign-in link to an email. The answer is the same whoever's email it is. */
  askForSignInLink: async (email: string) => {
    await ask('/api/sign-in/links', 'POST', { email });
  },
  /** Signs this browser in with the token of a sign-in link. `not-found` is a link that no longer works. */
  openSignInLink: async (token: string) => {
    await ask('/api/sign-in', 'POST', { token });
  },
  /** Who is invited to a chapter and has not joined yet. For a lead: `not-allowed` for anybody else. */
  invitations: async (chapter: string) =>
    pendingInvitationsSchema.parse(await (await ask(`/api/c/${chapter}/invitations`)).json())
      .invitations,
  /** Invites people to a chapter, all or nobody: the new list of who is invited, or who was refused and why. */
  invite: async (chapter: string, people: Invite['people']) => {
    try {
      const invited = await ask(`/api/c/${chapter}/invitations`, 'POST', { people });
      return pendingInvitationsSchema.parse(await invited.json());
    } catch (error) {
      if (!(error instanceof Refused) || error.said?.status !== 409) throw error;
      return inviteRefusedSchema.parse(await error.said.json());
    }
  },
  /** Sends an invitation again: a new link for 14 days, and the one before it stops working. */
  resendInvitation: async (chapter: string, id: string) => {
    await ask(`/api/c/${chapter}/invitations/${id}/resend`, 'POST');
  },
  cancelInvitation: async (chapter: string, id: string) => {
    await ask(`/api/c/${chapter}/invitations/${id}`, 'DELETE');
  },
  /** Opens an invitation with its link's token: the chapter joined, and whether this browser is signed in now. `not-found` is one that no longer works. */
  openInvitation: async (token: string) =>
    invitationOpenedSchema.parse(await (await ask('/api/invitation', 'POST', { token })).json()),
  /** What a request to connect asks of the signed-in person in a chapter. `request` is the query the app that asks sent the browser with. */
  consent: async (chapter: string, request: string) =>
    consentSchema.parse(await (await ask(`/api/c/${chapter}/connector/consent${request}`)).json()),
  /** Sends the person's answer to a request to connect, and says where the browser goes with it. */
  answerConsent: async (chapter: string, decision: ConsentDecision) =>
    consentAnswerSchema.parse(
      await (await ask(`/api/c/${chapter}/connector/consent`, 'POST', decision)).json(),
    ),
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
