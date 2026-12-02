import { type Crew } from '@nucleate/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { refusalOf, type Refusal } from '../api';
import { fetchCrew } from './crew-api';

type Status = 'checking' | 'ready' | 'identity' | Refusal;
interface Place {
  key: string;
  start: number | null;
  end: number | null;
}
function keyboardPlace(): Place | undefined {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !active.dataset.crewFocus) return;
  return {
    key: active.dataset.crewFocus,
    start: active instanceof HTMLInputElement ? active.selectionStart : null,
    end: active instanceof HTMLInputElement ? active.selectionEnd : null,
  };
}

/** A returning tab verifies its current member before it draws any private event data or draft.
 * A write crossing that check can finish only against the resulting, verified view. */
export function useCrewAccess(chapter: string, id: string, member: string) {
  const [status, setStatus] = useState<Status>('checking');
  const [crew, setCrew] = useState<Crew>();
  const current = useRef<Status>('checking');
  const revision = useRef(0);
  const mounted = useRef(false);
  const waiting = useRef(new Set<(valid: boolean) => void>());
  const place = useRef<Place | undefined>(undefined);
  const finish = useCallback((state: Status, fresh?: Crew) => {
    current.current = state;
    flushSync(() => {
      if (fresh || state === 'identity') setCrew(fresh);
      setStatus(state);
    });
    for (const resolve of waiting.current) resolve(state === 'ready');
    waiting.current.clear();
  }, []);
  const hide = useCallback(() => {
    if (current.current !== 'checking') place.current = keyboardPlace();
    current.current = 'checking';
    revision.current++;
    flushSync(() => {
      setStatus('checking');
    });
  }, []);
  const read = useCallback(async () => {
    const ticket = ++revision.current;
    try {
      const data = await fetchCrew(chapter, id);
      if (!mounted.current || ticket !== revision.current) return;
      if (data.memberId !== member) {
        finish('identity');
        return;
      }
      finish('ready', data);
    } catch (error) {
      if (mounted.current && ticket === revision.current) finish(refusalOf(error));
    }
  }, [chapter, id, member, finish]);
  const check = useCallback(() => {
    hide();
    void read();
  }, [hide, read]);
  useEffect(() => {
    mounted.current = true;
    void read();
    const visibility = () => {
      if (document.hidden) hide();
      else check();
    };
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) check();
    };
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', visibility);
    const waiters = waiting.current;
    return () => {
      mounted.current = false;
      revision.current++;
      for (const resolve of waiters) resolve(false);
      waiters.clear();
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', shown);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [check, hide, read]);
  useLayoutEffect(() => {
    const saved = place.current;
    if (status === 'checking' || !saved) return;
    place.current = undefined;
    if (document.activeElement !== document.body) return;
    const target = status === 'ready' ? saved.key : 'recovery';
    const control = document.querySelector<HTMLElement>(
      `[data-crew-focus="${CSS.escape(target)}"]`,
    );
    control?.focus();
    if (control instanceof HTMLInputElement && saved.start !== null && saved.end !== null)
      control.setSelectionRange(saved.start, saved.end);
  }, [status]);
  const verified = () =>
    current.current === 'checking'
      ? new Promise<boolean>((resolve) => waiting.current.add(resolve))
      : Promise.resolve(current.current === 'ready');
  const stillHere = () => mounted.current;
  const refresh = () => {
    check();
    return verified();
  };
  async function afterReturn(ticket: number, refreshIfChanged: boolean) {
    if (!stillHere()) return false;
    if (ticket === revision.current && current.current === 'ready') return true;
    if (!(await verified()) || !stillHere()) return false;
    if (refreshIfChanged) return refresh();
    return true;
  }
  return { status, crew, check, refresh, setCrew, revision, afterReturn };
}
