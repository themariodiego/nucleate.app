import { useCallback, useRef } from 'react';
import type { ReadMember } from '../tab-member';
import { useTabMember } from '../use-tab-member';

/** Keep the current recipient's controls mounted for live updates. A tab return still covers the
 * whole private view until the member guard has verified it. */
export function useRecipient<T>(chapter: string, member: string, read: ReadMember<T>) {
  const { state, guard } = useTabMember(chapter, member, read);
  const latest = useRef(0);
  const refresh = useCallback(() => {
    const ticket = guard.ticket();
    if (!ticket) {
      guard.check();
      return;
    }
    const order = ++latest.current;
    void read(chapter, member).then(
      (answer) => {
        if (order === latest.current) ticket.update(answer);
      },
      () => {
        if (order === latest.current && ticket.current()) guard.check();
      },
    );
  }, [chapter, member, read, guard]);
  return { state, guard, refresh };
}
