import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLeaveGuard } from '../ui/leave-guard';

const empty = { note: '', links: '' };
type HandInContext = [typeof empty, (value: typeof empty) => void, (suppressed: boolean) => void];
export const HandIn = createContext<HandInContext | null>(null);

/** On a notification the draft and its native leave sheet stay mounted outside the covered DOM. */
export function HandInOwner({
  children,
  release = false,
  suppress = false,
  focus,
}: {
  children: ReactNode;
  release?: boolean;
  suppress?: boolean;
  focus?: { remember: () => void; restore: () => void };
}) {
  const [draft, setDraft] = useState(empty);
  if (release && draft !== empty) setDraft(empty);
  const childSuppressed = useRef(false);
  const setChildSuppressed = useCallback((value: boolean) => {
    childSuppressed.current = value;
  }, []);
  const guard = useLeaveGuard(
    () =>
      !release &&
      !suppress &&
      !childSuppressed.current &&
      (draft.note !== '' || draft.links !== ''),
    focus,
  );
  const value = useMemo<HandInContext>(
    () => [draft, setDraft, setChildSuppressed],
    [draft, setChildSuppressed],
  );
  return (
    <HandIn value={value}>
      {children}
      {guard}
    </HandIn>
  );
}

export function HandInDraft({
  children,
  release,
  suppress = release,
}: {
  children: ReactNode;
  release: boolean;
  suppress?: boolean;
}) {
  const outer = useContext(HandIn);
  const setOuter = outer?.[1];
  const setOuterSuppressed = outer?.[2];
  useLayoutEffect(() => {
    setOuterSuppressed?.(suppress);
    if (release) setOuter?.(empty);
  }, [release, suppress, setOuter, setOuterSuppressed]);
  useLayoutEffect(
    () => () => {
      setOuterSuppressed?.(false);
    },
    [setOuterSuppressed],
  );
  return outer ? (
    children
  ) : (
    <HandInOwner release={release} suppress={suppress}>
      {children}
    </HandInOwner>
  );
}
