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
  const [message, setMessage] = useState<'cancelled' | 'check' | null>(null);
  const version = useRef(0);
  const writing = useRef(false);
  const recover = useRef(false);
  const refuse = useCallback((error: unknown) => {
    recover.current = Boolean(document.activeElement?.closest('main'));
    setAnswer({
      state: 'refused',
      refusal: memberChanged(error) ? 'member-changed' : refusalOf(error),
    });
  }, []);
  const readAt = useCallback(
    async (request: number) => {
      try {
        const data = await api.event(chapter, id, member);
        if (request === version.current) setAnswer({ state: 'ready', data });
      } catch (error) {
        if (request === version.current) refuse(error);
      }
    },
    [chapter, id, member, refuse],
  );
  const read = useCallback(async () => {
    if (!writing.current) await readAt(++version.current);
  }, [readAt]);
  useEffect(() => {
    void read();
    const focus = () => void read();
    window.addEventListener('focus', focus);
    return () => {
      version.current++;
      window.removeEventListener('focus', focus);
    };
  }, [read]);
  useLive(chapter, {
    onFirstOpen: () => void read(),
    onReopen: () => void read(),
    onEvent: (event) => {
      if (event === liveEvents.events) void read();
    },
  });
  async function change(joined: boolean) {
    if (writing.current) return;
    writing.current = true;
    const request = ++version.current;
    setPending(true);
    setMessage(null);
    try {
      const data = await api.signup(chapter, id, member, joined);
      if (request !== version.current) return;
      setAnswer({ state: 'ready', data });
      if (!joined) setMessage('cancelled');
    } catch (error) {
      if (request !== version.current) return;
      if (memberChanged(error) || refusalOf(error) !== 'failed') {
        refuse(error);
        return;
      }
      // A lost reply can follow a committed change. Read it back before offering another action.
      setMessage('check');
      recover.current = Boolean(document.activeElement?.closest('main'));
      await readAt(request);
    } finally {
      if (request === version.current) {
        writing.current = false;
        setPending(false);
      }
    }
    if (request === version.current) await read();
  }
  function recoverFocus(node: HTMLElement | null) {
    if (!node || !recover.current) return;
    recover.current = false;
    if (document.activeElement === document.body) node.focus();
  }
  return { answer, pending, message, change, read, recoverFocus, recover };
}
