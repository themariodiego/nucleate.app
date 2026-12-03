import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useTabMember } from '../use-tab-member';
import { keyboardIsOnPage } from '../ui/keyboard';
import { fetchCrew } from './crew-api';

interface Place {
  key: string;
  selection?: {
    start: number;
    end: number;
    direction: 'forward' | 'backward' | 'none';
  };
}

export function useCrewAccess(chapter: string, id: string, member: string) {
  const place = useRef<Place | undefined>(undefined);
  const rememberPlace = useCallback(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !active.dataset.crewFocus) return;
    const saved: Place = { key: active.dataset.crewFocus };
    if (
      active instanceof HTMLInputElement &&
      active.selectionStart !== null &&
      active.selectionEnd !== null
    )
      saved.selection = {
        start: active.selectionStart,
        end: active.selectionEnd,
        direction: active.selectionDirection ?? 'none',
      };
    place.current = saved;
  }, []);
  const read = useCallback(
    async (slug: string, expected: string) => {
      const data = await fetchCrew(slug, id, expected);
      return { memberId: data.memberId, data };
    },
    [id],
  );
  const { state, guard } = useTabMember(chapter, member, read, rememberPlace);
  const crew = state.kind === 'ready' ? state.data : undefined;
  // The writer stays mounted during a check so a browser without storage keeps its draft. Only
  // the fixed currency used in its storage key is retained. The guard supplies all visible data.
  const [lastCurrency, setLastCurrency] = useState<string>();
  const currency = crew ? (crew.budget?.currency ?? 'none') : undefined;
  useLayoutEffect(() => {
    if (currency) setLastCurrency(currency);
    else if (state.kind === 'changed') setLastCurrency(undefined);
  }, [currency, state.kind]);
  useLayoutEffect(() => {
    const saved = place.current;
    if (state.kind === 'checking' || state.kind === 'refused' || !saved) return;
    place.current = undefined;
    if (!keyboardIsOnPage()) return;
    const key = state.kind === 'ready' ? saved.key : 'recovery';
    const control = document.querySelector<HTMLElement>(`[data-crew-focus="${CSS.escape(key)}"]`);
    control?.focus();
    if (control instanceof HTMLInputElement && saved.selection) {
      const { start, end, direction } = saved.selection;
      control.setSelectionRange(start, end, direction);
    }
  }, [state]);
  return {
    state,
    guard,
    crew,
    currency: state.kind === 'changed' ? undefined : (currency ?? lastCurrency),
  };
}
