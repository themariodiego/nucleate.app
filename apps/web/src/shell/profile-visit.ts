import type { Me, OwnProfile } from '@nucleate/shared';
import { createContext, useLayoutEffect, useMemo } from 'react';
import { api } from '../api';
import { onRecipientDenial } from '../notifications/recipient-check';
import { sessionChannel } from '../session-change';
import type { ReadMember } from '../tab-member';

const readProfile = async (chapter: string, member: string) => {
  const data = await api.me(chapter, member);
  return { memberId: data.member.id, data };
};
export const ShellProfile = createContext<{ read: ReadMember<Me>; forget?: () => void }>({
  read: readProfile,
});

/** Share the chapter's own-profile answer and its successful edits within one foreground visit. */
export function useProfileVisit(chapter: string) {
  const visit = useMemo(() => {
    let cached: Me | undefined;
    let revision = 0;
    let stopWatching: (() => void) | undefined;
    const forget = () => {
      revision++;
      cached = undefined;
      stopWatching?.();
      stopWatching = undefined;
    };
    const load = async (expected?: string) => {
      if (cached && cached.member.id === expected) return cached;
      const request = ++revision;
      const data = await api.me(chapter, expected);
      if (revision === request && !document.hidden && document.hasFocus()) {
        cached = data;
        stopWatching?.();
        stopWatching = onRecipientDenial(chapter, data.member.id, forget);
      }
      return data;
    };
    const read: ReadMember<Me> = async (slug, member) => {
      if (slug !== chapter) return readProfile(slug, member);
      const data = await load(member);
      return { memberId: data.member.id, data };
    };
    return {
      load,
      read,
      forget,
      keep(saved: Partial<OwnProfile>) {
        revision++;
        if (cached) cached = { ...cached, member: { ...cached.member, ...saved } };
      },
      keepChapter(saved: Partial<Me['chapter']>) {
        revision++;
        if (cached) cached = { ...cached, chapter: { ...cached.chapter, ...saved } };
      },
    };
  }, [chapter]);
  useLayoutEffect(() => {
    const hidden = () => {
      if (document.hidden) visit.forget();
    };
    const changes = sessionChannel();
    changes?.addEventListener('message', visit.forget);
    window.addEventListener('blur', visit.forget);
    window.addEventListener('pagehide', visit.forget);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      changes?.close();
      window.removeEventListener('blur', visit.forget);
      window.removeEventListener('pagehide', visit.forget);
      document.removeEventListener('visibilitychange', hidden);
      visit.forget();
    };
  }, [visit]);
  return visit;
}
