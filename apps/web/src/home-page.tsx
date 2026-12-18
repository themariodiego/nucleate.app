import { api } from './api';
import { FeedCard } from './feed/feed-card';
import { homeApi } from './home/home-api';
import { HomeStartCard } from './home/home-start-card';
import { HomeUpNextCard } from './home/home-up-next-card';
import { HomeWeekCard } from './home/home-week-card';
import { NotificationsCard } from './notifications/notifications-card';
import { useRecipient } from './notifications/use-recipient';
import { OnboardingCard } from './onboarding-card';
import { useMe } from './shell/chapter';
import { useMemberRows } from './use-member-rows';

const readFeed = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.feed(chapter, memberId),
});
const readSteps = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.onboarding(chapter, memberId),
});

/**
 * A chapter's Home at a glance (story 4.3): starts with What are you working on?, held task
 * choices, and one dismissible What's new line; then My week, Up next (next due task, next event,
 * and live Working now), Your first steps, Notifications, and the chapter Feed.
 */
export function HomeScreen() {
  const { member, chapter } = useMe();
  const home = useMemberRows(chapter.slug, member.id, homeApi.read);
  const feed = useRecipient(chapter.slug, member.id, readFeed);
  const steps = useRecipient(chapter.slug, member.id, readSteps);

  const finished =
    steps.state.kind === 'ready' &&
    steps.state.data.length > 0 &&
    steps.state.data.every((step) => step.done);

  return (
    <>
      <HomeStartCard key={`${chapter.slug}:${member.id}:start`} loaded={home} />
      <HomeWeekCard key={`${chapter.slug}:${member.id}:week`} loaded={home} />
      <HomeUpNextCard key={`${chapter.slug}:${member.id}:up-next`} loaded={home} />
      <OnboardingCard key={`${chapter.slug}:${member.id}`} result={steps} />
      <NotificationsCard
        refreshSteps={steps.refresh}
        refreshFeed={feed.refresh}
        refreshAtAGlance={home.refresh}
      />
      <FeedCard key={member.id} onboarded={finished} loaded={feed} />
    </>
  );
}
