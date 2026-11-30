import { liveEvents, timeZoneOrDevice } from '@nucleate/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { useEffect } from 'react';
import { api, useAnswer, useLive } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { MailPreferencesCard } from './mail-preferences';
import { notificationsWaiting, Told } from './notifications-card';

const words = text.notifications;
const read = 'notification-read';
export function NotificationBell({ chapter }: { chapter: string }) {
  const count = useAnswer(() => api.unreadCount(chapter));
  useLive(
    chapter,
    {
      onEvent: (event) => {
        if (event === liveEvents.notifications) count.refresh();
      },
      onReopen: count.refresh,
    },
    true,
  );
  useEffect(() => {
    window.addEventListener(read, count.refresh);
    return () => {
      window.removeEventListener(read, count.refresh);
    };
  }, [count.refresh]);
  return (
    <Link
      to="/$chapter/notifications"
      params={{ chapter }}
      aria-label={count.state === 'ready' ? words.count(count.data) : words.title}
      className="inline-flex min-h-control-dense min-w-control-dense flex-col items-center justify-center self-end rounded-control bg-surface hover:bg-line sm:min-h-control sm:min-w-control sm:flex-row sm:gap-4 sm:px-8"
    >
      <Bell className="size-24" strokeWidth={1.5} aria-hidden />
      {count.state === 'ready' && count.data > 0 && (
        <span className="text-body-sm">{count.data > 99 ? '99+' : count.data}</span>
      )}
    </Link>
  );
}

export function NotificationsScreen() {
  const { chapter, member } = useMe();
  const rows = useAnswer(() => api.notifications(chapter.slug, true));
  useLive(
    chapter.slug,
    {
      onEvent: (event) => {
        if (event === liveEvents.notifications) rows.refresh();
      },
      onReopen: rows.refresh,
    },
    true,
  );
  const keyboard = useTitleTakesKeyboard();
  return (
    <>
      <Card className="grid gap-16">
        <h1 {...keyboard} className="text-title sm:text-title-lg">
          {words.title}
        </h1>
        <h2 className="text-title-sm">{words.unread}</h2>
        {rows.state === 'loading' && <p role="status">{text.load.waiting}</p>}
        {rows.state === 'refused' && <NotLoaded says={words.notLoaded} retry={rows.retry} />}
        {rows.state === 'ready' &&
          (rows.data.length ? (
            <ul aria-label={words.unread} className="divide-y divide-line">
              {rows.data.map((told) => (
                <Told fromBell key={told.id} told={told} zone={timeZoneOrDevice(member.timeZone)} />
              ))}
            </ul>
          ) : (
            <p>{words.caughtUp}</p>
          ))}
      </Card>
      <MailPreferencesCard />
    </>
  );
}

export function OpenNotification({ id }: { id: string }) {
  const { chapter } = useMe();
  const answer = useAnswer(() => api.openNotification(chapter.slug, id));
  const target = answer.state === 'ready' ? answer.data : undefined;
  const navigate = useNavigate();
  useEffect(() => {
    if (!target) return;
    window.dispatchEvent(new Event(read));
    void navigate({
      to: '/$chapter/task/$id',
      params: { chapter: chapter.slug, id: target },
      replace: true,
      state: { pressed: true },
    });
  }, [target, navigate, chapter.slug]);
  return answer.state === 'refused' ? (
    <Card>
      <NotLoaded says={words.notLoaded} retry={answer.retry} />
    </Card>
  ) : (
    notificationsWaiting
  );
}
