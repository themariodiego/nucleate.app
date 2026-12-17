import {
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';
import { ChapterCovered, ChapterLive } from './api';
import { reportMemberRefusal } from './notifications/recipient-check';
import { isDeletingAccount, sessionChannel } from './session-change';
import { createTabMember, type ReadMember } from './tab-member';

/** Supply a stable read that authenticates the chapter and returns the responding member's ID. */
export function useTabMember<T>(
  chapter: string,
  member: string,
  read: ReadMember<T>,
  beforeCover?: () => void,
  collection = false,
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
        (error, current, object) => {
          reportMemberRefusal(chapter, member, error, current, collection && !object);
        },
      ),
    [chapter, member, read, collection],
  );
  const covered = useContext(ChapterCovered);
  const wasCovered = useRef(covered);
  useLayoutEffect(() => {
    const returned = wasCovered.current && !covered;
    wasCovered.current = covered;
    const { kind } = guard.snapshot();
    if (returned && (kind === 'ready' || kind === 'checking')) guard.check();
  }, [covered, guard]);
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
    const onSessionChange = () => {
      if (!isDeletingAccount()) guard.check();
    };
    changes?.addEventListener('message', onSessionChange);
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
