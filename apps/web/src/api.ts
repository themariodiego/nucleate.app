import {
  commentEntrySchema,
  consentAnswerSchema,
  consentSchema,
  cheersSchema,
  feedCommentsSchema,
  feedSchema,
  feedPageSchema,
  publicationSchema,
  invitationOpenedSchema,
  inviteRefusedSchema,
  meSchema,
  memberChangeRefusedSchema,
  notificationsSchema,
  notificationOpenedSchema,
  mailPreferencesSchema,
  type MailKind,
  ownProfileSchema,
  peopleSchema,
  onboardingSchema,
  onboardingReport,
  type ChecklistChange,
  playbooksSchema,
  versionsSchema,
  suggestionsSchema,
  type GuideChange,
  type GuideContent,
  pendingInvitationsSchema,
  personSchema,
  sessionSchema,
  taskRefusedSchema,
  taskSchema,
  templateRefusedSchema,
  templateSchema,
  teamRefusedSchema,
  teamsSchema,
  type Assign,
  type ConsentDecision,
  type GiveBack,
  type Invite,
  type NewTask,
  type NewTeam,
  type NewTemplate,
  type MemberChange,
  type Profile,
  type SendBack,
  type TaskChange,
  type Submit,
  type TaskMove,
} from '@nucleate/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { announceSessionChange } from './session-change';
import { keepLive, type LiveHandlers } from './live';

/** Why the server did not give what was asked for: nobody is signed in (401), it is not for this person's role (403), it is not there for this person (404), what was sent cannot be used (400), too many requests (429), or it could not be reached or failed. */
export type Refusal =
  'signed-out' | 'not-allowed' | 'not-found' | 'unusable' | 'too-many-requests' | 'failed';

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

export const conflictOf = (error: unknown) =>
  error instanceof Refused && error.said?.status === 409 ? error.said : undefined;
export const responseStatus = (error: unknown) =>
  error instanceof Refused ? error.said?.status : undefined;

/** A successful read can also identify a different member in its response. */
export const differentMember = new Error('Different chapter member');
export const memberChanged = (error: unknown) =>
  error === differentMember || responseStatus(error) === 412;

/** A write or membership read received a refusal that may mean the member lost access. */
export const requiresAccessCheck = (error: unknown) =>
  memberChanged(error) || [401, 403, 404].includes(responseStatus(error) ?? 0);

/** Whether the server answered at all, refusing: a request with no answer may have been carried out. */
export const wasAnswered = (error: unknown) => error instanceof Refused && error.said !== undefined;

/** How long an answer of the server is waited for, in milliseconds. */
const answerWithin = 20_000;

/**
 * Asks the server one thing, sending `body` along if there is one: a file as it is, anything else
 * as JSON. Every answer but a good one becomes a `Refusal`.
 */
export async function ask(
  path: string,
  method = 'GET',
  body?: unknown,
  headers?: Record<string, string>,
  signal?: AbortSignal,
): Promise<Response> {
  const sent =
    body instanceof Blob
      ? { headers: { 'Content-Type': body.type }, body }
      : body !== undefined && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        };
  // Writes validate their actor in the body. Mark them as member-bound at the session boundary too.
  const member =
    body && typeof body === 'object' && 'expectedMember' in body ? body.expectedMember : undefined;
  const extra = typeof member === 'string' ? { 'X-Expected-Member': member, ...headers } : headers;
  // An answer that does not come in 20 seconds is not waited for: the screen says it could not be
  // loaded, and a change says that no answer came, rather than wait with nothing said.
  const stop = new AbortController();
  const abort = () => {
    stop.abort();
  };
  if (signal?.aborted) stop.abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const limit = setTimeout(abort, answerWithin);
  const response = await fetch(path, {
    method,
    ...sent,
    ...(extra && { headers: { ...(sent && sent.headers), ...extra } }),
    signal: stop.signal,
  })
    .catch(() => undefined)
    .finally(() => {
      clearTimeout(limit);
      signal?.removeEventListener('abort', abort);
    });
  if (response?.ok) return response;
  const refusals: Record<number, Refusal> = {
    400: 'unusable',
    401: 'signed-out',
    403: 'not-allowed',
    404: 'not-found',
    429: 'too-many-requests',
  };
  // Only a 409 says why, and its asker reads it. Any other refusal's words are let go of unread:
  // an answer nobody reads keeps its request open for as long as the page stands. Words that
  // cannot be let go of are left where they are: the refusal is what the asker is told.
  if (response && response.status !== 409) void response.body?.cancel().catch(() => undefined);
  throw new Refused(refusals[response?.status ?? 0] ?? 'failed', response);
}

/**
 * A change to a chapter's teams: the teams as they are now, or why it was not made (a 409). A team
 * that is not there is `not-found`, and a change the member may not make `not-allowed`.
 */
async function changeTeams(
  chapter: string,
  path: string,
  method: string,
  actor: string,
  body?: unknown,
) {
  try {
    const changed = await ask(`/api/c/${chapter}/teams${path}`, method, body, {
      'X-Expected-Member': actor,
    });
    return teamsSchema.parse(await changed.json());
  } catch (error) {
    if (!(error instanceof Refused) || error.said?.status !== 409) throw error;
    return teamRefusedSchema.parse(await error.said.json());
  }
}

/**
 * A lead's change to one member: the member as they are now, or `lastLead` (a 409) where the
 * change would leave the chapter without a lead. Nobody there is `not-found`, and a change the
 * member may not make `not-allowed`.
 */
async function changeMember(chapter: string, id: string, change: MemberChange, actor: string) {
  try {
    const changed = await ask(`/api/c/${chapter}/people/${id}`, 'PATCH', change, {
      'X-Expected-Member': actor,
    });
    return personSchema.parse(await changed.json());
  } catch (error) {
    if (!(error instanceof Refused) || error.said?.status !== 409) throw error;
    return memberChangeRefusedSchema.parse(await error.said.json());
  }
}

/**
 * Writes a task: a new one, or, named by its `id`, a change to one that is not on the board. The
 * task as it is now, or why it was not written (a 409): its team or playbook is gone, or the task
 * was published or decided on meanwhile. A change the member may not make is `not-allowed`.
 */
async function writeTask(chapter: string, asked: NewTask | TaskChange, id?: string) {
  try {
    const at = `/api/c/${chapter}/tasks${id ? `/${id}` : ''}`;
    return taskSchema.parse(await (await ask(at, id ? 'PUT' : 'POST', asked)).json());
  } catch (error) {
    if (!(error instanceof Refused) || error.said?.status !== 409) throw error;
    return taskRefusedSchema.parse(await error.said.json());
  }
}

/**
 * Moves a task on the board (stories 3.3 to 3.5): claims it, gives it back with a reason, assigns
 * it to a member, hands it in for review with a note and links, approves it, or sends it back
 * with a comment. The task as it stands, or why it was not moved (a 409): it has gone to somebody
 * else, whoever is to hold it holds three already, the member named is nobody here, or it moved
 * meanwhile. A move the member may not make is `not-allowed`.
 */
async function moveTask(
  chapter: string,
  id: string,
  move: TaskMove,
  asked: GiveBack | Assign | Submit | SendBack | undefined,
  expected: string,
) {
  try {
    const at = `/api/c/${chapter}/tasks/${id}/${move}`;
    const headers = { 'X-Expected-Member': expected };
    return taskSchema.parse(await (await ask(at, 'POST', asked, headers)).json());
  } catch (error) {
    if (!(error instanceof Refused) || error.said?.status !== 409) throw error;
    return taskRefusedSchema.parse(await error.said.json());
  }
}

/**
 * Writes a comment on a task (story 3.6): a new one, or, named by its `comment`, a change to one of
 * the member's own. The comment as it is now, or why it was not written (a 409): somebody it
 * mentions is no member here. One that is not the member's to change is `not-allowed`, and a
 * comment or task that is gone `not-found`.
 */
async function writeComment(
  chapter: string,
  task: string,
  body: string,
  comment?: string,
  expected?: string,
) {
  try {
    const at = `/api/c/${chapter}/tasks/${task}/comments${comment ? `/${comment}` : ''}`;
    return commentEntrySchema.parse(
      await (
        await ask(
          at,
          comment ? 'PUT' : 'POST',
          { body },
          expected ? { 'X-Expected-Member': expected } : undefined,
        )
      ).json(),
    );
  } catch (error) {
    if (!(error instanceof Refused) || error.said?.status !== 409) throw error;
    return taskRefusedSchema.parse(await error.said.json());
  }
}

/**
 * Keeps a task's words as a template (story 3.8): the template as it is kept, or why it was not (a
 * 409): its team or playbook is gone, or the chapter has a template of this title already. One the
 * member may not save is `not-allowed`.
 */
async function saveTemplate(chapter: string, asked: NewTemplate) {
  try {
    const saved = await ask(`/api/c/${chapter}/templates`, 'POST', asked);
    return templateSchema.parse(await saved.json());
  } catch (error) {
    if (!(error instanceof Refused) || error.said?.status !== 409) throw error;
    return templateRefusedSchema.parse(await error.said.json());
  }
}

/**
 * The one way the web app talks to its server. Each answer is checked against the schema in
 * `packages/shared` that its route is typed by, so the two cannot drift apart unseen.
 */
export const api = {
  /** The chapters the signed-in person belongs to. */
  session: async () => sessionSchema.parse(await (await ask('/api/session')).json()),
  /** Who the signed-in person is in a chapter, named as it is in the address, with their profile there. */
  me: async (chapter: string, member?: string) => {
    const me = meSchema.parse(
      await (
        await ask(
          `/api/c/${chapter}/me`,
          'GET',
          undefined,
          member ? { 'X-Expected-Member': member } : undefined,
        )
      ).json(),
    );
    if (member !== undefined && me.member.id !== member) throw differentMember;
    return me;
  },
  /** Saves the signed-in person's profile in a chapter, whole, and answers it as it is kept. */
  saveProfile: async (chapter: string, profile: Profile, member: string) =>
    ownProfileSchema.parse(
      await (
        await ask(`/api/c/${chapter}/me`, 'PUT', profile, { 'X-Expected-Member': member })
      ).json(),
    ),
  /** Sends a new photo, a small JPEG, and answers its name. */
  sendPhoto: async (chapter: string, jpeg: Blob, member: string) => {
    const sent = await ask(`/api/c/${chapter}/me/photo`, 'PUT', jpeg, {
      'X-Expected-Member': member,
    });
    return ownProfileSchema.pick({ photo: true }).parse(await sent.json()).photo;
  },
  removePhoto: async (chapter: string, member: string) => {
    await ask(`/api/c/${chapter}/me/photo`, 'DELETE', undefined, { 'X-Expected-Member': member });
  },
  /** Everybody in a chapter a member may see, by name, as its members see them: for a lead, who is paused as well. */
  people: async (chapter: string, member: string) =>
    peopleSchema.parse(
      await (
        await ask(`/api/c/${chapter}/people`, 'GET', undefined, { 'X-Expected-Member': member })
      ).json(),
    ).people,
  changeMember,
  /** Another member of a chapter, as its members see them. `not-found` is nobody there. */
  person: async (chapter: string, id: string, member: string) =>
    personSchema.parse(
      await (
        await ask(`/api/c/${chapter}/people/${encodeURIComponent(id)}`, 'GET', undefined, {
          'X-Expected-Member': member,
        })
      ).json(),
    ),
  signOut: async () => {
    await ask('/api/session', 'DELETE');
    announceSessionChange('signed-out');
  },
  /** Asks for a sign-in link to an email. The answer is the same whoever's email it is. */
  askForSignInLink: async (email: string) => {
    await ask('/api/sign-in/links', 'POST', { email });
  },
  /** Signs this browser in with the token of a sign-in link. `not-found` is a link that no longer works. */
  openSignInLink: async (token: string) => {
    await ask('/api/sign-in', 'POST', { token });
    announceSessionChange();
  },
  /** Who is invited to a chapter and has not joined yet. For a lead: `not-allowed` for anybody else. */
  invitations: async (chapter: string, member: string) =>
    pendingInvitationsSchema.parse(
      await (
        await ask(`/api/c/${chapter}/invitations`, 'GET', undefined, {
          'X-Expected-Member': member,
        })
      ).json(),
    ).invitations,
  /** Invites people to a chapter, all or nobody: the new list of who is invited, or who was refused and why. */
  invite: async (chapter: string, people: Invite['people'], expectedMember: string) => {
    try {
      const invited = await ask(`/api/c/${chapter}/invitations`, 'POST', {
        people,
        expectedMember,
      });
      return pendingInvitationsSchema.parse(await invited.json());
    } catch (error) {
      if (!(error instanceof Refused) || error.said?.status !== 409) throw error;
      return inviteRefusedSchema.parse(await error.said.json());
    }
  },
  /** Sends an invitation again: a new link for 14 days, and the one before it stops working. */
  resendInvitation: async (chapter: string, id: string, member: string) => {
    await ask(`/api/c/${chapter}/invitations/${id}/resend`, 'POST', undefined, {
      'X-Expected-Member': member,
    });
  },
  cancelInvitation: async (chapter: string, id: string, member: string) => {
    await ask(`/api/c/${chapter}/invitations/${id}`, 'DELETE', undefined, {
      'X-Expected-Member': member,
    });
  },
  /** A chapter's teams, with the people they name. */
  teams: async (chapter: string, member: string) =>
    teamsSchema.parse(
      await (
        await ask(`/api/c/${chapter}/teams`, 'GET', undefined, { 'X-Expected-Member': member })
      ).json(),
    ),
  startTeam: (chapter: string, team: NewTeam, actor: string) =>
    changeTeams(chapter, '', 'POST', actor, team),
  addToTeam: (chapter: string, team: string, member: string, actor: string) =>
    changeTeams(chapter, `/${team}/members`, 'POST', actor, { members: [member] }),
  /** Takes a member off a team: a lead removes them, or the member leaves. */
  removeFromTeam: (chapter: string, team: string, member: string, actor: string) =>
    changeTeams(chapter, `/${team}/members/${member}`, 'DELETE', actor),
  nameTeamCoordinator: (chapter: string, team: string, member: string, actor: string) =>
    changeTeams(chapter, `/${team}/coordinator`, 'PUT', actor, { member }),
  askToJoin: (chapter: string, team: string, actor: string) =>
    changeTeams(chapter, `/${team}/requests`, 'POST', actor),
  answerRequest: (chapter: string, team: string, member: string, accept: boolean, actor: string) =>
    changeTeams(chapter, `/${team}/requests/${member}`, 'POST', actor, { accept }),
  writeTask,
  moveTask,
  saveTemplate,
  /** Deletes a template (story 3.8). `not-found` is one that is gone already. */
  deleteTemplate: async (chapter: string, id: string) => {
    await ask(`/api/c/${chapter}/templates/${id}`, 'DELETE');
  },
  writeComment,
  /** Deletes one of the member's own comments. */
  deleteComment: async (chapter: string, task: string, comment: string, expected?: string) => {
    await ask(
      `/api/c/${chapter}/tasks/${task}/comments/${comment}`,
      'DELETE',
      undefined,
      expected ? { 'X-Expected-Member': expected } : undefined,
    );
  },
  /** The chapter's finished work, newest first, and the signed-in member's own XP (story 3.5). */
  feed: async (chapter: string, member: string) =>
    feedSchema.parse(
      await (
        await ask(`/api/c/${chapter}/feed`, 'GET', undefined, { 'X-Expected-Member': member })
      ).json(),
    ),
  olderFeed: async (chapter: string, before: string, member: string) =>
    feedPageSchema.parse(
      await (
        await ask(`/api/c/${chapter}/feed?before=${encodeURIComponent(before)}`, 'GET', undefined, {
          'X-Expected-Member': member,
        })
      ).json(),
    ),
  cheer: async (chapter: string, item: string, on: boolean, expectedMember: string) =>
    cheersSchema.parse(
      await (
        await ask(`/api/c/${chapter}/feed/${encodeURIComponent(item)}/cheer`, 'PUT', {
          on,
          expectedMember,
        })
      ).json(),
    ),
  feedComments: async (
    chapter: string,
    item: string,
    member: string,
    comment?: { id: string; body: string },
  ) =>
    feedCommentsSchema.parse(
      await (
        await ask(
          `/api/c/${chapter}/feed/${encodeURIComponent(item)}/comments`,
          comment ? 'PUT' : 'GET',
          comment,
          { 'X-Expected-Member': member },
        )
      ).json(),
    ),
  publication: async (chapter: string, id: string, member: string) => {
    const data = publicationSchema.parse(
      await (
        await ask(
          `/api/c/${chapter}/feed/publications/${encodeURIComponent(id)}`,
          'GET',
          undefined,
          {
            'X-Expected-Member': member,
          },
        )
      ).json(),
    );
    return { memberId: data.viewerId, data };
  },
  /** What the signed-in member has been told in a chapter, newest first. */
  mailPreferences: async (chapter: string, member: string) =>
    mailPreferencesSchema.parse(
      await (
        await ask(`/api/c/${chapter}/notifications/preferences`, 'GET', undefined, {
          'X-Expected-Member': member,
        })
      ).json(),
    ),
  changeMailPreference: async (chapter: string, kind: MailKind, enabled: boolean, member: string) =>
    mailPreferencesSchema.parse(
      await (
        await ask(
          `/api/c/${chapter}/notifications/preferences`,
          'PUT',
          { kind, enabled },
          { 'X-Expected-Member': member },
        )
      ).json(),
    ),
  stopMail: async (token: string) =>
    (await ask('/api/unsubscribe', 'POST', { token })).headers.get('X-Chapter-Slug'),
  unreadCount: async (chapter: string, expected: string) => {
    const { count } = (await (
      await ask(`/api/c/${chapter}/notifications/count`, 'GET', undefined, {
        'X-Expected-Member': expected,
      })
    ).json()) as {
      count: number;
    };
    return count;
  },
  openNotification: async (chapter: string, id: string, expectedMember: string) => {
    return notificationOpenedSchema.parse(
      await (
        await ask(`/api/c/${chapter}/notifications/${encodeURIComponent(id)}/read`, 'POST', {
          expectedMember,
        })
      ).json(),
    ).subject;
  },
  onboarding: async (chapter: string, member: string) =>
    onboardingSchema.parse(
      await (
        await ask(`/api/c/${chapter}/onboarding`, 'GET', undefined, { 'X-Expected-Member': member })
      ).json(),
    ),
  onboardingReport: async (chapter: string, change?: ChecklistChange) =>
    onboardingReport.parse(
      await (
        await ask(`/api/c/${chapter}/onboarding/manage`, change ? 'PATCH' : 'GET', change)
      ).json(),
    ),
  tickCustom: async (chapter: string, id: string, member: string) => {
    await ask(
      `/api/c/${chapter}/onboarding/steps/${encodeURIComponent(id)}/done`,
      'PUT',
      undefined,
      { 'X-Expected-Member': member },
    );
  },
  readPlaybook: async (chapter: string, id: string, member: string) => {
    await ask(`/api/c/${chapter}/playbooks/${encodeURIComponent(id)}/read`, 'POST', undefined, {
      'X-Expected-Member': member,
    });
  },
  playbooks: async (chapter: string, member: string) =>
    playbooksSchema.parse(
      await (
        await ask(`/api/c/${chapter}/playbooks`, 'GET', undefined, { 'X-Expected-Member': member })
      ).json(),
    ),
  publishGuide: async (
    chapter: string,
    id: string,
    write: GuideChange | { content: GuideContent },
    expectedMember: string,
  ) => {
    const path = '/api/c/' + chapter + '/playbooks';
    try {
      if ('base' in write)
        await ask(path + '/' + encodeURIComponent(id), 'PUT', { ...write, expectedMember });
      else await ask(path, 'POST', { id, ...write, expectedMember });
      return 'saved' as const;
    } catch (error) {
      if (error instanceof Refused && error.said?.status === 409) return 'conflict' as const;
      throw error;
    }
  },
  guideVersions: async (chapter: string, id: string) =>
    versionsSchema.parse(
      await (
        await ask('/api/c/' + chapter + '/playbooks/' + encodeURIComponent(id) + '/versions')
      ).json(),
    ),
  guideSuggestions: async (chapter: string, id: string, member: string) =>
    suggestionsSchema.parse(
      await (
        await ask(
          '/api/c/' + chapter + '/playbooks/' + encodeURIComponent(id) + '/suggestions',
          'GET',
          undefined,
          { 'X-Expected-Member': member },
        )
      ).json(),
    ),
  suggestGuideChange: (
    chapter: string,
    guide: string,
    id: string,
    body: string,
    expectedMember: string,
  ) =>
    ask('/api/c/' + chapter + '/playbooks/' + encodeURIComponent(guide) + '/suggestions', 'PUT', {
      id,
      body,
      expectedMember,
    }),
  notifications: async (chapter: string, unread: boolean, expected: string) =>
    notificationsSchema.parse(
      await (
        await ask(`/api/c/${chapter}/notifications${unread ? '?unread=1' : ''}`, 'GET', undefined, {
          'X-Expected-Member': expected,
        })
      ).json(),
    ).notifications,
  /** Opens an invitation with its link's token: the chapter joined, and whether this browser is signed in now. `not-found` is one that no longer works. */
  openInvitation: async (token: string) => {
    const opened = invitationOpenedSchema.parse(
      await (await ask('/api/invitation', 'POST', { token })).json(),
    );
    if (opened.signedIn) announceSessionChange('invitation-signed-in');
    return opened;
  },
  /** What a request to connect asks of the signed-in person in a chapter. `request` is the query the app that asks sent the browser with. */
  consent: async (chapter: string, request: string) =>
    consentSchema.parse(await (await ask(`/api/c/${chapter}/connector/consent${request}`)).json()),
  /** Sends the person's answer to a request to connect, and says where the browser goes with it. */
  answerConsent: async (chapter: string, decision: ConsentDecision) =>
    consentAnswerSchema.parse(
      await (await ask(`/api/c/${chapter}/connector/consent`, 'POST', decision)).json(),
    ),
};

/** Where a photo that an answer names is shown from. */
export const photoAt = (chapter: string, photo: string | null) =>
  photo ? `/api/c/${chapter}/photos/${photo}` : undefined;

type Answer<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  | { state: 'refused'; refusal: Refusal; error: unknown };

/** Covered route effects must discard pending replies and reauthorize their data on return. */
export const ChapterCovered = createContext(false);

/**
 * Asks the server when a screen opens, and again when `retry` is called. `question` is asked as it
 * was first given. `refresh` asks again too, but quietly, for a screen that was told something
 * changed (`useLive`): what is shown stays until the new answer comes, and a refused refresh
 * leaves it there, since the next change will ask again.
 */
export function useAnswer<T>(
  question: () => Promise<T>,
  initial?: T,
): Answer<T> & { retry: () => void; refresh: () => void } {
  const covered = useContext(ChapterCovered);
  const [ask] = useState(() => question);
  const [answer, setAnswer] = useState<Answer<T>>(() =>
    initial !== undefined ? { state: 'ready', data: initial } : { state: 'loading' },
  );
  const [attempt, setAttempt] = useState({ count: 0, quiet: false });
  const skipInitial = useRef(initial !== undefined);
  // A retained view can reconnect with old data. Withdrawable rows need a new answer before paint.
  useLayoutEffect(() => {
    if (covered) {
      skipInitial.current = false;
      setAnswer({ state: 'loading' });
    }
  }, [covered]);
  useEffect(() => {
    if (covered) return;
    if (skipInitial.current && attempt.count === 0) {
      skipInitial.current = false;
      return;
    }
    let wanted = true;
    ask().then(
      (data) => {
        if (wanted) setAnswer({ state: 'ready', data });
      },
      (error: unknown) => {
        if (wanted) {
          // A refresh can supersede the first request. If nothing has loaded, show its error.
          setAnswer((before) =>
            attempt.quiet && before.state === 'ready'
              ? before
              : { state: 'refused', refusal: refusalOf(error), error },
          );
        }
      },
    );
    return () => {
      wanted = false;
    };
  }, [ask, attempt, covered]);
  const retry = useCallback(() => {
    setAnswer({ state: 'loading' });
    setAttempt((before) => ({ count: before.count + 1, quiet: false }));
  }, []);
  const refresh = useCallback(() => {
    setAttempt((before) => ({ count: before.count + 1, quiet: true }));
  }, []);
  return { ...answer, retry, refresh };
}

/** All live views of this shell belong to the same verified chapter member. */
export const ChapterLive = createContext<
  | {
      member: string;
      restricted: Set<() => void>;
      retryRefused: Set<() => void>;
      revoke: () => void;
    }
  | undefined
>(undefined);

/**
 * Keeps a tab's socket into a chapter open while a screen stands (story 3.2, `keepLive` in
 * `live.ts`), and hands each word the chapter's store sends to `onEvent`: that something changed,
 * never what (`liveEvents`). The screen then asks for what it shows anew, through the routes; it
 * asks anew as well whenever the socket comes back after it was lost (`onReopen`), since a change
 * made meanwhile was never heard. The route checks membership before any socket is opened. When
 * five opens in a row are refused, the tab asks `/me` whether it may still open the chapter: only
 * an answer that says not (signed out, or no longer a member) ends the socket; no answer at all,
 * as from a network that is down, lets it go on trying.
 */
export function useLive(
  chapter: string,
  handlers: Omit<LiveHandlers, 'stillAllowed'>,
  notifications = false,
): void {
  const access = useContext(ChapterLive);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    const at = new URL(`/api/c/${chapter}/live`, location.href);
    if (notifications) at.searchParams.set('notifications', '1');
    at.protocol = at.protocol === 'https:' ? 'wss:' : 'ws:';
    const recheck = () => latest.current.onRevoked?.();
    access?.restricted.add(recheck);
    const stop = keepLive(at.href, {
      onEvent: (event) => {
        latest.current.onEvent(event);
      },
      onFirstOpen: () => latest.current.onFirstOpen?.(),
      onRevoked: access?.revoke ?? recheck,
      onReopen: () => {
        latest.current.onReopen();
      },
      stillAllowed: () =>
        api.me(chapter, access?.member).then(
          () => true,
          (error: unknown) => !requiresAccessCheck(error),
        ),
    });
    return () => {
      access?.restricted.delete(recheck);
      stop();
    };
  }, [access, chapter, notifications]);
}
