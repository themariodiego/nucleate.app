import type { Me, OwnProfile } from '@nucleate/shared';
import { createContext, useLayoutEffect, useMemo } from 'react';
import { api } from '../api';
import { clearOfflineData } from '../pwa/offline-shell';
import { isDeletingAccount, sessionChannel } from '../session-change';
import { clearSavedDrafts } from '../pwa/boot';
import type { ReadMember } from '../tab-member';

const readProfile = async (chapter: string, member: string) => {
  const data = await api.me(chapter, member);
  return { memberId: data.member.id, data };
};
export const ShellProfile = createContext<{
  read: ReadMember<Me>;
  forget?: () => void;
}>({
  read: readProfile,
});

/** Share the chapter's own-profile answer and its successful edits within one foreground visit. */
export function useProfileVisit(
  chapter: string,
  restoreIdentity: (me: Me) => void,
  refuse: (error: unknown) => void,
  loadMe: (slug: string, expected?: string) => Promise<Me> = api.me,
  initial?: Me,
) {
  const visit = useMemo(() => {
    let cached: Me | undefined =
      initial && !document.hidden && document.hasFocus() ? initial : undefined;
    let revision = 0;
    let deniedMember: string | undefined;
    const forget = () => {
      revision++;
      cached = undefined;
    };
    const load = async (expected?: string) => {
      if (cached && cached.member.id === expected) return cached;
      const request = ++revision;
      let data: Me;
      try {
        data = await loadMe(chapter, expected);
      } catch (error) {
        if (
          deniedMember &&
          expected === deniedMember &&
          request === revision &&
          !document.hidden &&
          document.hasFocus()
        )
          refuse(error);
        throw error;
      }
      if (revision === request && !document.hidden && document.hasFocus()) {
        cached = data;
        if (deniedMember && expected === deniedMember && data.member.id === expected) {
          deniedMember = undefined;
          restoreIdentity(data);
        }
      }
      return data;
    };
    const recover = () => {
      if (deniedMember && !document.hidden && document.hasFocus())
        void load(deniedMember).catch(() => undefined);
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
      recover,
      deny(member: string) {
        const first = deniedMember !== member;
        forget();
        deniedMember = member;
        // All panels discard their old receipts before the fresh chapter read starts.
        queueMicrotask(recover);
        return first;
      },
      keep(saved: Partial<OwnProfile>) {
        revision++;
        if (cached) cached = { ...cached, member: { ...cached.member, ...saved } };
      },
      keepChapter(saved: Partial<Me['chapter']>) {
        revision++;
        if (cached) cached = { ...cached, chapter: { ...cached.chapter, ...saved } };
      },
    };
  }, [chapter, restoreIdentity, refuse, loadMe, initial]);
  useLayoutEffect(() => {
    const hidden = () => {
      if (document.hidden) visit.forget();
      else visit.recover();
    };
    const changed = () => {
      if (isDeletingAccount()) return;
      clearOfflineData();
      clearSavedDrafts();
      visit.forget();
      visit.recover();
    };
    const changes = sessionChannel();
    changes?.addEventListener('message', changed);
    window.addEventListener('focus', visit.recover);
    window.addEventListener('blur', visit.forget);
    window.addEventListener('pagehide', visit.forget);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      changes?.close();
      window.removeEventListener('focus', visit.recover);
      window.removeEventListener('blur', visit.forget);
      window.removeEventListener('pagehide', visit.forget);
      document.removeEventListener('visibilitychange', hidden);
      visit.forget();
    };
  }, [visit]);
  return visit;
}
