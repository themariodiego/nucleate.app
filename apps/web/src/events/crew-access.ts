import { liveEvents } from '@nucleate/shared';
import { useLive } from '../api';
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
  const refusedWrite = useRef(false);
  const card = useRef<HTMLDivElement>(null);
  const place = useRef<Place | undefined>(undefined);
  const draftWasOpen = useRef<boolean | undefined>(undefined);
  const rememberPlace = useCallback(() => {
    if (card.current)
      card.current.style.setProperty(
        '--crew-height',
        `${card.current.getBoundingClientRect().height}px`,
      );
    const disclosure = card.current?.querySelector<HTMLDetailsElement>('details[data-wrap-draft]');
    if (disclosure) draftWasOpen.current = disclosure.open;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !active.dataset.crewFocus) return;
    const saved: Place = { key: active.dataset.crewFocus };
    if (
      (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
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
  const { state, guard } = useTabMember(chapter, member, read, rememberPlace, undefined, true);
  const crew = state.kind === 'ready' ? state.data : undefined;
  useLive(chapter, {
    onFirstOpen: guard.check,
    onRevoked: guard.check,
    onReopen: guard.check,
    onEvent: (event) => {
      if (event === liveEvents.eventProgress || event === liveEvents.events) guard.check();
    },
  });
  const boundary = crew?.verifyAt;
  const [hadRoster, setHadRoster] = useState(false);
  useLayoutEffect(() => {
    if (crew?.checkIn) setHadRoster(true);
    else if (state.kind === 'changed') setHadRoster(false);
  }, [crew, state.kind]);
  useLayoutEffect(() => {
    if (boundary == null) return;
    const timer = window.setTimeout(
      guard.check,
      Math.min(2147483647, Math.max(0, boundary - performance.now())),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [boundary, guard]);
  // The writer stays mounted during a check so a browser without storage keeps its draft. Only
  // the fixed currency used in its storage key is retained. The guard supplies all visible data.
  const [lastCurrency, setLastCurrency] = useState<string>();
  const currency = crew ? (crew.budget?.currency ?? 'none') : undefined;
  useLayoutEffect(() => {
    if (currency) setLastCurrency(currency);
    else if (state.kind === 'changed') setLastCurrency(undefined);
  }, [currency, state.kind]);
  useLayoutEffect(() => {
    if (state.kind === 'checking' || state.kind === 'refused') return;
    if (state.kind === 'ready') refusedWrite.current = false;
    if (state.kind === 'ready' && draftWasOpen.current !== undefined) {
      const disclosure = card.current?.querySelector<HTMLDetailsElement>(
        'details[data-wrap-draft]',
      );
      if (disclosure) disclosure.open = draftWasOpen.current;
    }
    draftWasOpen.current = undefined;
    const saved = place.current;
    if (!saved) return;
    place.current = undefined;
    if (!keyboardIsOnPage()) return;
    const key = state.kind === 'ready' ? saved.key : 'recovery';
    const original = card.current?.querySelector<HTMLElement>(
      `[data-crew-focus="${CSS.escape(key)}"]`,
    );
    const confirmation = card.current?.querySelector<HTMLElement>('[data-created-line]');
    // The retry or now-readonly input can still exist in the commit that resolves the add.
    // Its successor is the receipt, so the owner can reach Continue or the comparison by Tab.
    const replaced =
      key === 'retry' ||
      key === 'notice' ||
      key === 'save-line' ||
      (original instanceof HTMLInputElement && original.readOnly);
    const published =
      state.kind === 'ready' &&
      state.data.wrapUp &&
      (key.startsWith('wrap-') || key === 'publish-wrap') &&
      !((key === 'wrap-draft' || key === 'wrap-discard') && original?.getClientRects().length);
    const successor = published
      ? (card.current?.querySelector<HTMLElement>('[data-crew-focus="wrap-draft"]') ??
        card.current?.querySelector<HTMLElement>('[data-crew-focus="publish-wrap"]'))
      : undefined;
    const closedCheckIn =
      state.kind === 'ready' && state.data.checkIn === null && key.startsWith('attendee-')
        ? card.current?.querySelector<HTMLElement>('[data-crew-focus="check-in-status"]')
        : undefined;
    const control =
      closedCheckIn ??
      successor ??
      (confirmation && replaced
        ? confirmation
        : original?.getClientRects().length
          ? original
          : key.startsWith('attendee-')
            ? card.current?.querySelector<HTMLElement>('[data-crew-focus="check-in-status"]')
            : confirmation);
    if (!control) return;
    control.focus({ preventScroll: true });
    const bounds = control.getBoundingClientRect();
    const middle = Math.max(0, Math.min(innerHeight - 1, bounds.top + bounds.height / 2));
    const visible = document.elementFromPoint(bounds.left + bounds.width / 2, middle);
    if (bounds.top < 0 || bounds.bottom > innerHeight || !control.contains(visible))
      control.scrollIntoView({ block: 'center' });
    if (
      (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) &&
      saved.selection
    ) {
      const { start, end, direction } = saved.selection;
      control.setSelectionRange(start, end, direction);
    }
  }, [state]);
  return {
    state,
    guard,
    card,
    refusedWrite,
    lostRoster: crew?.checkIn === null && hadRoster,
    crew,
    currency: state.kind === 'changed' ? undefined : (currency ?? lastCurrency),
  };
}
