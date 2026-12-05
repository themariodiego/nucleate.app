import { useCallback, useLayoutEffect, useRef } from 'react';
import { wasAnswered } from '../api';
import type { ReadMember } from '../tab-member';
import { useTabMember } from '../use-tab-member';
import { denyRecipient, onRecipientDenial, recipientDenied } from './recipient-check';

/** Keep the current recipient's controls mounted for live updates. A tab return still covers the
 * whole private view until the member guard has verified it. */
export function useRecipient<T>(
  chapter: string,
  member: string,
  read: ReadMember<T>,
  beforeCover?: () => void,
  { keepVerifiedWhenOffline = false }: { keepVerifiedWhenOffline?: boolean } = {},
) {
  const report = useCallback(
    (error: unknown) => denyRecipient(chapter, member, error),
    [chapter, member],
  );
  const { state, guard } = useTabMember(chapter, member, read, beforeCover, true);
  useLayoutEffect(
    () => onRecipientDenial(chapter, member, guard.withdraw),
    [chapter, member, guard],
  );
  const latest = useRef(0);
  const refresh = useCallback(() => {
    const ticket = guard.ticket();
    if (!ticket) {
      const current = guard.snapshot();
      if (current.kind === 'checking') guard.check();
      else if (current.kind === 'refused' && !recipientDenied(current.error))
        guard.refreshRefused();
      return;
    }
    const order = ++latest.current;
    void read(chapter, member, ticket.current).then(
      (answer) => {
        if (order === latest.current) ticket.update(answer);
      },
      (error: unknown) => {
        if (order !== latest.current || !ticket.current() || report(error)) return;
        if (!keepVerifiedWhenOffline || wasAnswered(error)) guard.check();
      },
    );
  }, [chapter, member, read, guard, report, keepVerifiedWhenOffline]);
  return { state, guard, refresh };
}
