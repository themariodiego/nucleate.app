import { timeZoneOrDevice } from '@nucleate/shared';
import { useLayoutEffect, useRef } from 'react';
import { api } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { useMemberFocus } from '../ui/member-focus';
import { recipientFocus, RecipientRefused } from './recipient-refused';
import { MailPreferencesCard } from './mail-preferences';
import { Told } from './notifications-card';
import { MemberChanged } from '../ui/member-changed';
import { useUnread } from './notifications-screen';
const words = text.notifications;
const unreadFor = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.notifications(chapter, true, memberId),
});

export function NotificationsScreen() {
  const { chapter, member } = useMe();
  const { remember, restore } = useMemberFocus();
  const { state: rows, guard } = useUnread(chapter.slug, member.id, unreadFor, remember);
  const inbox = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    restore(recipientFocus(rows), (key) => {
      if (!key.startsWith('unread-')) return false;
      const next = inbox.current?.querySelector<HTMLElement>('[data-member-focus]');
      next?.focus();
      return Boolean(next);
    });
  }, [rows, restore]);
  const keyboard = useTitleTakesKeyboard();
  return (
    <>
      <Card ref={inbox} className="grid gap-16">
        <h1 {...keyboard} className="text-title sm:text-title-lg">
          {words.title}
        </h1>
        <h2 className="text-title-sm">{words.unread}</h2>
        {rows.kind === 'changed' && <MemberChanged />}
        {rows.kind === 'checking' && <p role="status">{text.load.waiting}</p>}
        {rows.kind === 'refused' && <RecipientRefused error={rows.error} retry={guard.check} />}
        {rows.kind === 'ready' &&
          (rows.data.length ? (
            <ul aria-label={words.unread} className="divide-y divide-line">
              {rows.data.map((told) => (
                <Told fromBell key={told.id} told={told} zone={timeZoneOrDevice(member.timeZone)} />
              ))}
            </ul>
          ) : (
            <p data-member-focus="unread-empty" tabIndex={-1}>
              {words.caughtUp}
            </p>
          ))}
      </Card>
      <MailPreferencesCard
        key={chapter.slug + member.id}
        verified={rows.kind === 'ready'}
        remember={remember}
        restore={restore}
      />
    </>
  );
}
