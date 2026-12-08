import { useCallback, useRef } from 'react';
import { requiresAccessCheck } from './api';
import { useTabMember } from './use-tab-member';

/** Bind foreground reads and quiet updates to the same member and active visit. */
export function useMemberRows<T>(
  chapter: string,
  member: string,
  read: (chapter: string, member: string) => Promise<T>,
  collection = true,
  beforeCover?: () => void,
) {
  const bound = useCallback(
    async (slug: string, memberId: string) => ({
      memberId,
      data: await read(slug, memberId),
    }),
    [read],
  );
  const { state, guard } = useTabMember(chapter, member, bound, beforeCover, collection);
  const latest = useRef(0);
  /** Reads again; `apply` runs the update the answer makes, as `useStaysInWindow`'s `steady` does. */
  const refreshThrough = (apply: (update: () => boolean) => void) => {
    const ticket = guard.ticket();
    if (!ticket) {
      if (guard.snapshot().kind === 'checking') guard.check();
      return;
    }
    const order = ++latest.current;
    void bound(chapter, member).then(
      (answer) => {
        if (order === latest.current) apply(() => ticket.update(answer));
      },
      (error: unknown) => {
        if (order === latest.current && ticket.current() && requiresAccessCheck(error))
          guard.deny(error);
      },
    );
  };
  const refresh = () => {
    refreshThrough((update) => void update());
  };
  const actions = { guard, retry: guard.check, refresh, refreshThrough };
  if (state.kind === 'ready') return { ...actions, state: 'ready' as const, data: state.data };
  return {
    ...actions,
    state: state.kind === 'checking' ? ('loading' as const) : ('refused' as const),
  };
}
