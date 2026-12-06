import { type PlanningWrite } from '@nucleate/shared';
import { draftSchema, planningListSchema, reviewSchema } from '@nucleate/shared/event-planning';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ask, memberChanged, refusalOf, responseStatus } from '../api';
import { useMemberFocus } from '../ui/member-focus';
import { keyboardIsOnPage } from '../ui/keyboard';
import { useTabMember } from '../use-tab-member';
import { planningWords as words } from '../text';
import { actionOf, confirmed, usePlanningWork, type Receipt } from './use-planning-work';

export interface PlanningRoute {
  desk: 'proposal-reviews' | 'event-drafts';
  id: string | undefined;
}

/** The same verified address owns its read, submitted write, receipt and keyboard result. */
export function usePlanningWorkspace(chapter: string, member: string, { desk, id }: PlanningRoute) {
  const path = '/api/c/' + chapter + '/' + desk + (id ? '/' + encodeURIComponent(id) : '');
  const verify = useCallback(
    async (_slug: string, expected: string) => {
      const schema = !id
        ? planningListSchema
        : desk === 'proposal-reviews'
          ? reviewSchema
          : draftSchema;
      const data = schema.parse(
        await (await ask(path, 'GET', undefined, { 'X-Expected-Member': expected })).json(),
      );
      return { memberId: data.memberId, data };
    },
    [path, id, desk],
  );
  const scope = useRef<HTMLDivElement>(null);
  const { remember, restore } = useMemberFocus(scope);
  const { state, guard } = useTabMember(chapter, member, verify, remember);
  useLayoutEffect(() => {
    restore(state.kind, () => true);
  }, [restore, state]);
  const work = usePlanningWork(JSON.stringify(['planning', chapter, member, desk, id ?? '']));
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<keyof typeof words.pending>();
  const busy = useRef(false);
  const result = useRef<HTMLParagraphElement>(null);
  const activating = useRef<Element | null>(null);
  const focusAfter = useRef(false);
  const data = state.kind === 'ready' ? state.data : undefined;
  const say = (value: string) => {
    const active = document.activeElement;
    focusAfter.current = active === activating.current || keyboardIsOnPage();
    setMessage(value);
  };
  const success = (receipt: Receipt) => {
    const action = actionOf(receipt.body);
    const newer = work.finish(receipt);
    const messages = {
      approve: words.approved,
      decline: words.declined,
      question: newer ? words.earlierQuestion : words.asked,
      create: newer ? words.earlierCreation : words.created,
      save: newer ? words.earlierSaved : words.saved,
      publish: words.published,
    };
    say(messages[action]);
  };
  const receipt = work.value.pending;
  // A response may have been lost or arrived while this route was closed. Only the verified
  // resource can settle that earlier request. Its generation stays distinct from later typing.
  useLayoutEffect(() => {
    if (!data || !receipt || busy.current) return;
    if (confirmed(receipt, data)) success(receipt);
    else if ('base' in receipt.body && 'version' in data && data.version !== receipt.body.base) {
      work.release();
      say(words.conflict);
    }
  });
  useLayoutEffect(() => {
    if (!data || !message || !focusAfter.current || !result.current) return;
    focusAfter.current = false;
    result.current.focus({ preventScroll: true });
    result.current.scrollIntoView({ block: 'center' });
  }, [data, message]);
  const perform = async (sent: Receipt) => {
    const ticket = guard.ticket();
    if (!ticket || busy.current) return;
    busy.current = true;
    activating.current = document.activeElement;
    setMessage('');
    setPending(actionOf(sent.body));
    let outcome: 'saved' | 'unconfirmed' | 'conflict' = 'saved';
    try {
      try {
        await ask(path, 'publish' in sent.body ? 'PUT' : 'POST', sent.body);
      } catch (error) {
        ticket.report(error);
        if (memberChanged(error) || refusalOf(error) === 'signed-out') {
          if (ticket.current()) guard.check();
          return;
        }
        outcome = responseStatus(error) === 409 ? 'conflict' : 'unconfirmed';
      }
      if (!(await ticket.resume(() => undefined, true))) return;
      const reading = guard.ticket();
      if (!reading) return;
      const answer = await verify(chapter, member);
      if (!reading.update(answer)) {
        guard.check();
        return;
      }
      if (outcome === 'saved' || confirmed(sent, answer.data)) success(sent);
      else if (outcome === 'conflict') {
        work.release();
        say(words.conflict);
      } else say(words.failed);
    } catch {
      guard.check();
    } finally {
      busy.current = false;
      setPending(undefined);
    }
  };
  const write = (body: PlanningWrite) => {
    if (!guard.ticket() || busy.current || receipt) return;
    void perform(work.start(body));
  };

  return {
    scope,
    state,
    guard,
    work,
    data,
    message,
    setMessage,
    pending,
    result,
    receipt,
    perform,
    write,
  };
}
