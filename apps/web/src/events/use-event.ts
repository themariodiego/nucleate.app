import { liveEvents, type EventDetail } from '@nucleate/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, memberChanged, refusalOf, useLive, type Refusal } from '../api';

type Answer =
  | { state: 'loading' }
  | { state: 'ready'; data: EventDetail }
  | { state: 'refused'; refusal: Refusal | 'member-changed' };

/** A write supersedes earlier reads. A tab that changes identity must discard its private roster. */
export function useEvent(chapter: string, id: string, member: string) {
  const [answer, setAnswer] = useState<Answer>({ state: 'loading' });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<'cancelled' | 'left' | 'check' | null>(null);
  const [rosterVerified, setRosterVerified] = useState(false);
  const foreground = useRef(document.visibilityState === 'visible');
  const visit = useRef(0);
  const changes = useRef(0);
  const version = useRef(0);
  const writing = useRef(false);
  const recover = useRef(false);
  const signupButton = useRef<HTMLButtonElement | null>(null);
  const retryButton = useRef<HTMLButtonElement | null>(null);
  const needsRetry = useRef(false);
  const refuse = useCallback((error: unknown) => {
    needsRetry.current = true;
    recover.current = Boolean(document.activeElement?.closest('main'));
    setAnswer({
      state: 'refused',
      refusal: memberChanged(error) ? 'member-changed' : refusalOf(error),
    });
  }, []);
  const accept = useCallback((received: EventDetail) => {
    const data =
      received.signupOpen && Date.parse(received.startsAt) <= Date.now()
        ? { ...received, signupOpen: false }
        : received;
    const focused = document.activeElement;
    recover.current = Boolean(
      focused &&
      (focused === retryButton.current || (!data.signupOpen && focused === signupButton.current)),
    );
    setAnswer({ state: 'ready', data });
    return data;
  }, []);
  // An open tab can cross the start instant without a chapter event or a focus change.
  useEffect(() => {
    if (answer.state !== 'ready' || !answer.data.signupOpen) return;
    let timer: number;
    const start = Date.parse(answer.data.startsAt);
    const check = () => {
      const remaining = start - Date.now();
      if (remaining <= 0) accept(answer.data);
      else timer = window.setTimeout(check, Math.min(remaining, 2_147_483_647));
    };
    check();
    return () => {
      window.clearTimeout(timer);
    };
  }, [accept, answer]);
  const readAt = useCallback(
    async (request: number) => {
      const atVisit = visit.current;
      try {
        const data = await api.event(chapter, id, member);
        if (request === version.current) {
          needsRetry.current = false;
          const accepted = accept(data);
          setRosterVerified(foreground.current && atVisit === visit.current);
          return accepted;
        }
      } catch (error) {
        if (request === version.current) refuse(error);
      }
    },
    [accept, chapter, id, member, refuse],
  );
  const read = useCallback(async () => {
    if (!writing.current) await readAt(++version.current);
  }, [readAt]);
  // Keep the recovery control in place after a refusal. A socket opening or a returning
  // window can refresh a loaded event, but retrying a failed read is an explicit action.
  const refresh = useCallback(() => {
    if (!needsRetry.current) void read();
  }, [read]);
  useEffect(() => {
    void read();
    // Other tabs share this session cookie. Hide the names while away, including while a
    // returning tab waits for the server to confirm the same owner. Keep its controls mounted.
    const cover = () => {
      visit.current++;
      foreground.current = false;
      setRosterVerified(false);
    };
    const focus = () => {
      cover();
      foreground.current = document.visibilityState === 'visible';
      refresh();
    };
    const visibility = () => {
      if (document.hidden) cover();
      else focus();
    };
    window.addEventListener('blur', cover);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      version.current++;
      window.removeEventListener('blur', cover);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [read, refresh]);
  function eventChanged() {
    changes.current++;
    refresh();
  }
  useLive(chapter, {
    onFirstOpen: refresh,
    onReopen: eventChanged,
    onEvent: (event) => {
      if (event === liveEvents.events) eventChanged();
    },
  });
  async function change(joined: boolean) {
    if (writing.current) return;
    writing.current = true;
    const request = ++version.current;
    let recoveryVisit: number | undefined;
    let recoveredThrough = changes.current;
    setPending(true);
    setMessage(null);
    try {
      const data = await api.signup(chapter, id, member, joined);
      if (request !== version.current) return;
      accept(data);
      if (!joined)
        setMessage(
          answer.state === 'ready' && answer.data.signup === 'waiting' ? 'left' : 'cancelled',
        );
    } catch (error) {
      if (request !== version.current) return;
      if (memberChanged(error) || refusalOf(error) !== 'failed') {
        refuse(error);
        return;
      }
      // A lost reply can follow a committed change. Read it back before offering another action.
      recoveryVisit = visit.current;
      recoveredThrough = changes.current;
      const latest = await readAt(request);
      if (latest?.signupOpen && request === version.current) setMessage('check');
    } finally {
      if (request === version.current) {
        writing.current = false;
        setPending(false);
      }
    }
    // A successful write still needs its normal refresh. A reconciliation already read the
    // event, unless the member returned to this tab while that read was pending.
    if (
      request === version.current &&
      !needsRetry.current &&
      (recoveryVisit === undefined ||
        recoveredThrough !== changes.current ||
        (foreground.current && recoveryVisit !== visit.current))
    )
      await read();
  }
  function recoverFocus(node: HTMLElement | null) {
    if (!node || !recover.current) return;
    recover.current = false;
    if (document.activeElement === document.body) node.focus();
  }
  return {
    answer,
    pending,
    message,
    change,
    read,
    recoverFocus,
    recover,
    signupButton,
    retryButton,
    rosterVerified,
  };
}
