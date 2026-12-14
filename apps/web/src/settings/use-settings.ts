import { idInChapterSchema, type ChapterSettings, type SettingsChange } from '@nucleate/shared';
import {
  chapterSettingsSchema,
  settingsChangedSchema,
  settingsRefusedSchema,
} from '@nucleate/shared/settings-history';
import { useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import { ask, conflictOf, memberChanged, refusalOf, wasAnswered } from '../api';
import { KeepChapter } from '../shell/chapter';
import type { MemberAnswer } from '../tab-member';
import { settingsWords as words } from '../text';
import { giveKeyboardTo } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { useTabMember } from '../use-tab-member';

const verifiedSettings = chapterSettingsSchema.extend({ memberId: idInChapterSchema });
const verifiedChange = settingsChangedSchema.extend({ memberId: idInChapterSchema });
const path = (chapter: string) => '/api/c/' + chapter + '/settings';
async function verify(chapter: string, member: string): Promise<MemberAnswer<ChapterSettings>> {
  const data = verifiedSettings.parse(
    await (await ask(path(chapter), 'GET', undefined, { 'X-Expected-Member': member })).json(),
  );
  return { memberId: data.memberId, data };
}

/** A returned tab can settle its write only after verifying its original chapter lead. */
export function useSettings(chapter: string, member: string, beforeCover: () => void) {
  const dismiss = useRef<(() => void) | undefined>(undefined);
  const cover = () => {
    beforeCover();
    dismiss.current?.();
    dismiss.current = undefined;
  };
  const { state, guard } = useTabMember(chapter, member, verify, cover);
  const [refused, setRefused] = useState(false);
  const sequence = useRef(0);
  const keepChapter = useContext(KeepChapter);
  const ready = state.kind === 'ready' ? state.data : undefined;
  useLayoutEffect(() => {
    if (ready) keepChapter({ name: ready.settings.name, accent: ready.settings.accent });
  }, [ready, keepChapter]);
  const show = useToast();
  const toast = (content: Parameters<typeof show>[0]) => {
    dismiss.current = show(content);
  };
  useLayoutEffect(() => () => dismiss.current?.(), []);
  const change = async (asked: SettingsChange) => {
    const ticket = guard.ticket();
    if (!ticket) return false;
    const request = ++sequence.current;
    const apply = (answer: MemberAnswer<ChapterSettings>) => {
      return request === sequence.current && ticket.update(answer);
    };
    const reload = async () => {
      try {
        apply(await verify(chapter, member));
      } catch (error) {
        if (ticket.current() && (memberChanged(error) || refusalOf(error) !== 'failed'))
          guard.check();
      }
    };
    const writing = Object.keys(asked).length > 0;
    try {
      const changed = writing
        ? verifiedChange.parse(
            await (await ask(path(chapter), 'PATCH', { ...asked, expectedMember: member })).json(),
          )
        : undefined;
      const answer = changed
        ? { memberId: changed.memberId, data: changed }
        : await verify(chapter, member);
      return await ticket.resume((sameVisit) => {
        if (sameVisit && !apply(answer)) return;
        if (answer.memberId === member)
          toast({ message: changed?.changed.length ? words.saved : words.nothingChanged });
      }, true);
    } catch (error) {
      ticket.report(error);
      const refusal = refusalOf(error);
      if (memberChanged(error) || refusal === 'signed-out' || refusal === 'not-found') {
        if (ticket.current()) guard.check();
        return false;
      }
      const conflict = conflictOf(error);
      const reason = conflict && settingsRefusedSchema.parse(await conflict.json()).refused;
      await ticket.resume((sameVisit) => {
        if (refusal === 'not-allowed') {
          if (sameVisit) {
            setRefused(true);
            giveKeyboardTo(null);
          }
          return;
        }
        if (reason)
          toast({
            message: reason === 'currencyChanged' ? words.currencyChanged : words.xpRefused,
          });
        else
          toast({
            message: !writing
              ? words.notChecked
              : wasAnswered(error)
                ? words.notSaved
                : words.noAnswer,
          });
        if (sameVisit && writing && (reason || !wasAnswered(error))) void reload();
      }, true);
      return false;
    }
  };
  /** Silently reloads settings and history after an adjacent card (such as Slack) records a change. */
  const refresh = useCallback(() => {
    const ticket = guard.ticket();
    if (!ticket) return;
    const request = ++sequence.current;
    void verify(chapter, member)
      .then((answer) => {
        if (request === sequence.current) ticket.update(answer);
      })
      .catch((error: unknown) => {
        if (ticket.current() && (memberChanged(error) || refusalOf(error) !== 'failed'))
          guard.check();
      });
  }, [chapter, member, guard]);
  const notALead =
    refused ||
    (state.kind === 'refused' && ['not-allowed', 'not-found'].includes(refusalOf(state.error)));
  return { state, guard, change, refresh, notALead };
}
