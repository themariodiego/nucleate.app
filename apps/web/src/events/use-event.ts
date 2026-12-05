import { scheduledEvents } from './scheduled-event-api';
import { liveEvents, type EventDetail } from '@nucleate/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { memberChanged, refusalOf, useLive, type Refusal } from '../api';
import { useTabMember } from '../use-tab-member';

type Answer =
  | { state: 'loading' }
  | { state: 'ready'; data: EventDetail }
  | { state: 'refused'; refusal: Refusal | 'member-changed' };

export function useEvent(chapter: string, id: string, member: string) {
  const [answer, setAnswer] = useState<Answer>({ state: 'loading' });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<'cancelled' | 'left' | 'check' | null>(null);
  const changes = useRef(0);
  const version = useRef(0);
  const writing = useRef(false);
  const recover = useRef(false);
  const signupButton = useRef<HTMLButtonElement | null>(null);
  const retryButton = useRef<HTMLButtonElement | null>(null);
  const needsRetry = useRef(false);
  const coveredWidth = useRef<number | undefined>(undefined);
  const facts = useRef<HTMLDivElement>(null);
  const factsHeight = useRef<number | undefined>(undefined);
  const beforeCover = useCallback(() => {
    coveredWidth.current = signupButton.current?.getBoundingClientRect().width;
    factsHeight.current = facts.current?.getBoundingClientRect().height;
  }, []);
  const verify = useCallback(
    async (slug: string, expected: string) => {
      const data = await scheduledEvents.event(slug, id, expected);
      return { memberId: data.viewerId, data };
    },
    [id],
  );
  const { state, guard } = useTabMember(chapter, member, verify, beforeCover, undefined, true);
  const refuse = useCallback((refusal: Refusal | 'member-changed') => {
    needsRetry.current = true;
    recover.current = Boolean(document.activeElement?.closest('main'));
    setAnswer({ state: 'refused', refusal });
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
    needsRetry.current = false;
    setAnswer({ state: 'ready', data });
  }, []);
  // Keep the event's controls mounted through a foreground check. Only the guard's current
  // ready state can reveal the roster, and only its owner ticket can deliver a write outcome.
  useLayoutEffect(() => {
    if (state.kind === 'ready') accept(state.data);
    else if (state.kind === 'changed') refuse('member-changed');
    else if (state.kind === 'refused') refuse(refusalOf(state.error));
  }, [state, accept, refuse]);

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

  async function readAt(ticket: NonNullable<ReturnType<typeof guard.ticket>>, request: number) {
    try {
      const result = await verify(chapter, member);
      if (request === version.current) ticket.update(result);
    } catch (error) {
      if (request === version.current && ticket.current()) {
        if (memberChanged(error) || refusalOf(error) !== 'failed') guard.deny(error);
        else refuse('failed');
      }
    }
  }
  async function read() {
    // Checking a refused foreground verification starts a new owner-bound read.
    const ticket = guard.ticket();
    if (!ticket || needsRetry.current) {
      if (guard.snapshot().kind !== 'checking') guard.check();
      return;
    }
    if (!writing.current) await readAt(ticket, ++version.current);
  }
  function refresh() {
    if (guard.ticket() && !needsRetry.current && !writing.current) void read();
  }
  function eventChanged() {
    changes.current++;
    // A foreground read may already have captured the old signup. A fresh verification
    // invalidates that response. A hidden tab checks on its next entry.
    if (guard.snapshot().kind === 'checking') guard.check();
    else refresh();
  }
  useLive(chapter, {
    onFirstOpen: eventChanged,
    onRevoked: guard.check,
    onReopen: eventChanged,
    onEvent: (event) => {
      if (event === liveEvents.events) eventChanged();
    },
  });
  async function change(joined: boolean) {
    const ticket = guard.ticket();
    if (!ticket || writing.current || needsRetry.current) return;
    writing.current = true;
    const request = ++version.current;
    let checkedThrough: number | undefined;
    let delivered: boolean;
    setPending(true);
    setMessage(null);
    try {
      const data = await scheduledEvents.signup(chapter, id, member, joined);
      const beforeVerification = changes.current;
      delivered = await ticket.resume((sameVisit) => {
        if (sameVisit) ticket.update({ memberId: data.viewerId, data });
        else checkedThrough = beforeVerification;
        if (!joined)
          setMessage(
            answer.state === 'ready' && answer.data.signup === 'waiting' ? 'left' : 'cancelled',
          );
      }, true);
    } catch (error) {
      const refusal = memberChanged(error) ? 'member-changed' : refusalOf(error);
      if (refusal !== 'failed') {
        await ticket.resume((sameVisit) => {
          if (sameVisit) guard.deny(error);
        });
        return;
      }
      // A lost reply can follow a committed change. Only broadcasts after the start of this
      // read need a further read; a crossed visit is verified by the shared guard.
      checkedThrough = changes.current;
      if (ticket.current()) await readAt(ticket, request);
      delivered = await ticket.resume((_sameVisit, fresh) => {
        if (!needsRetry.current && fresh.signupOpen) setMessage('check');
      }, true);
    } finally {
      writing.current = false;
      setPending(false);
    }
    if (delivered && (checkedThrough === undefined || checkedThrough !== changes.current))
      refresh();
  }
  function recoverFocus(node: HTMLElement | null) {
    if (!node || !recover.current) return;
    recover.current = false;
    if (document.activeElement === document.body) node.focus();
  }
  return {
    guard,
    answer,
    pending,
    message,
    change,
    read,
    recoverFocus,
    recover,
    signupButton,
    coveredWidth,
    facts,
    factsHeight,
    retryButton,
    attendees: state.kind === 'ready' ? state.data.attendees : undefined,
    checking: state.kind === 'checking',
  };
}
