import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { refusalOf, responseStatus } from '../api';
import { sessionChannel } from '../session-change';
import { useMe } from '../shell/chapter';
import type { MemberAnswer } from '../tab-member';
import { useTabMember } from '../use-tab-member';
import { focusApi, type FocusRead } from './focus-api';

/** What a screen of the member's focus draws: the focus this tab verified, or why there is none to draw. */
type View =
  | ({ kind: 'ready' } & FocusRead)
  | { kind: 'checking' }
  | { kind: 'changed' }
  | { kind: 'refused'; error: unknown };

/** A change to the member's focus, as `focusApi` makes it. */
type Change = (chapter: string, member: string) => Promise<MemberAnswer<FocusRead>>;

/**
 * The member's own focus, for the Focus place and the session screen. It is read as every private
 * screen is, bound to the member this tab was opened as and again on each return to the tab
 * (`useTabMember`). One thing is its own: what was last verified stays on screen while the tab is
 * away and while it is checked again, since a session's time is looked at from another window,
 * beside the work. It is taken away at once when another tab says that the session of this
 * browser changed, and whenever a check does not answer for this member.
 */
export function useFocus() {
  const { chapter, member } = useMe();
  const { state, guard } = useTabMember(chapter.slug, member.id, focusApi.read, undefined, true);
  const [verified, setVerified] = useState<FocusRead>();
  const [pending, setPending] = useState<string>();
  const [notSent, setNotSent] = useState(0);
  const busy = useRef(false);
  useLayoutEffect(() => {
    if (state.kind === 'ready') setVerified(state.data);
    else if (state.kind !== 'checking') setVerified(undefined);
  }, [state]);
  useEffect(() => {
    const changes = sessionChannel();
    const forget = () => {
      setVerified(undefined);
    };
    changes?.addEventListener('message', forget);
    return () => {
      changes?.close();
    };
  }, []);

  /**
   * Makes one change at a time, named for the control that waits on it, and shows the focus the
   * server answers with. A change the session's state did not allow (`refused`) is answered with
   * the focus as it stands, which is shown; a session that is no longer there is read anew; a
   * change that got no answer is counted in `notSent`, and whether it was made shows at the next
   * reading.
   */
  const change = useCallback(
    async (name: string, make: Change): Promise<'done' | 'refused' | undefined> => {
      if (busy.current) return undefined;
      busy.current = true;
      setPending(name);
      setNotSent(0);
      try {
        // A press that brings the window back arrives while the member is checked: it waits.
        const ticket = guard.ticket() ?? ((await guard.verifyNow()) ? guard.ticket() : undefined);
        if (!ticket) return undefined;
        try {
          return ticket.update(await make(chapter.slug, member.id)) ? 'done' : undefined;
        } catch (error) {
          const stands = await focusApi.stands(error).catch(() => undefined);
          if (stands) return ticket.update(stands) ? 'refused' : undefined;
          if (responseStatus(error) === 404) guard.check();
          else if (refusalOf(error) === 'failed' || refusalOf(error) === 'unusable') {
            if (ticket.current()) setNotSent((count) => count + 1);
          } else guard.deny(error);
          return undefined;
        }
      } finally {
        busy.current = false;
        setPending(undefined);
      }
    },
    [chapter.slug, guard, member.id],
  );

  const view: View = verified
    ? { kind: 'ready', ...verified }
    : state.kind === 'ready'
      ? { kind: 'checking' }
      : state;
  return {
    view,
    retry: guard.check,
    /** The name of the change under way, if one is. */
    pending,
    /** Counts the changes that got no answer since the last one that did: nought when none. */
    notSent,
    change,
  };
}

/** What a card that changes the member's focus is handed: the change under way, and the way to make one. */
export type FocusChanges = Pick<ReturnType<typeof useFocus>, 'pending' | 'change'>;
