import {
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';
import { ChapterLive } from './api';
import { denyRecipient } from './notifications/recipient-check';
import { sessionChannel } from './session-change';
import { createTabMember, type ReadMember } from './tab-member';

/** Supply a stable read that authenticates the chapter and returns the responding member's ID. */
export function useTabMember<T>(
  chapter: string,
  member: string,
  read: ReadMember<T>,
  beforeCover?: () => void,
  onRefusal?: (error: unknown) => boolean,
  shareMismatch = false,
) {
  const chapterVisit = useContext(ChapterLive);
  const capture = useRef(beforeCover);
  useLayoutEffect(() => {
    capture.current = beforeCover;
  }, [beforeCover]);
  const guard = useMemo(
    () =>
      createTabMember(
        chapter,
        member,
        read,
        () => capture.current?.(),
        onRefusal,
        shareMismatch
          ? (error) => {
              denyRecipient(chapter, member, error);
            }
          : undefined,
      ),
    [chapter, member, read, onRefusal, shareMismatch],
  );
  useLayoutEffect(() => {
    const retry = () => {
      const { kind } = guard.snapshot();
      if (kind === 'refused' || kind === 'changed') guard.check();
    };
    chapterVisit?.retryRefused.add(retry);
    return () => {
      chapterVisit?.retryRefused.delete(retry);
    };
  }, [chapterVisit, guard]);
  // Commit the covered DOM before the browser can paint. Commit the verified DOM before a
  // waiting receipt gives the keyboard back to one of the owner's freshly restored fields.
  const subscribe = useCallback(
    (listener: () => void) =>
      guard.subscribe(() => {
        flushSync(listener);
      }),
    [guard],
  );
  const state = useSyncExternalStore(subscribe, guard.snapshot);
  useLayoutEffect(() => {
    const focus = () => {
      if (!document.hidden) guard.enter();
    };
    const visibility = () => {
      if (document.hidden || !document.hasFocus()) guard.leave();
      else guard.enter();
    };
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) visibility();
    };
    const changes = sessionChannel();
    changes?.addEventListener('message', guard.check);
    window.addEventListener('blur', guard.leave);
    window.addEventListener('focus', focus);
    window.addEventListener('pagehide', guard.leave);
    window.addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', visibility);
    visibility();
    return () => {
      changes?.close();
      window.removeEventListener('blur', guard.leave);
      window.removeEventListener('focus', focus);
      window.removeEventListener('pagehide', guard.leave);
      window.removeEventListener('pageshow', shown);
      document.removeEventListener('visibilitychange', visibility);
      guard.stop();
    };
  }, [guard]);
  return { state, guard };
}
