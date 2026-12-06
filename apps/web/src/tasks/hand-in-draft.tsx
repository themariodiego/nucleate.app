import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { useLeaveGuard } from '../ui/leave-guard';

const empty = { note: '', links: '' };
export const HandIn = createContext<[typeof empty, (value: typeof empty) => void] | null>(null);

/** On a notification the draft and its native leave sheet stay mounted outside the covered DOM. */
export function HandInOwner({
  children,
  release = false,
  focus,
}: {
  children: ReactNode;
  release?: boolean;
  focus?: { remember: () => void; restore: () => void };
}) {
  const [draft, setDraft] = useState(empty);
  if (release && draft !== empty) setDraft(empty);
  const guard = useLeaveGuard(() => !release && (draft.note !== '' || draft.links !== ''), focus);
  return (
    <HandIn value={[draft, setDraft]}>
      {children}
      {guard}
    </HandIn>
  );
}

export function HandInDraft({ children, release }: { children: ReactNode; release: boolean }) {
  const outer = useContext(HandIn);
  const setOuter = outer?.[1];
  useLayoutEffect(() => {
    if (release) setOuter?.(empty);
  }, [release, setOuter]);
  return outer ? children : <HandInOwner release={release}>{children}</HandInOwner>;
}
