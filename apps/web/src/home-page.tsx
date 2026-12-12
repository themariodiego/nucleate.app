import { api } from './api';
import { FeedCard } from './feed/feed-card';
import { NotificationsCard } from './notifications/notifications-card';
import { useRecipient } from './notifications/use-recipient';
import { OnboardingCard } from './onboarding-card';
import { useMe } from './shell/chapter';
import { PlaceScreen } from './shell/places';
import { text } from './text';

/**
 * A chapter's home: who is signed in and in which chapter, what will be here, under it what the
 * member has been told (story 3.3), and under that the chapter's finished work with the member's
 * own XP (story 3.5). The real home screen is Epic 4's.
 */
const readFeed = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.feed(chapter, memberId),
});
const readSteps = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.onboarding(chapter, memberId),
});

export function HomeScreen() {
  const { member, chapter } = useMe();
  const feed = useRecipient(chapter.slug, member.id, readFeed);
  const steps = useRecipient(chapter.slug, member.id, readSteps);
  const finished =
    steps.state.kind === 'ready' &&
    steps.state.data.length > 0 &&
    steps.state.data.every((step) => step.done);
  return (
    <>
      <PlaceScreen place="home">
        {/* Two lines are kept for the sentence, which is how many most names give it on any screen,
            and the card waits with them (apps/web/src/shell/chapter-shell.tsx). A name of any
            length breaks inside the card. */}
        <p className="min-h-two-lines text-body break-words">
          {text.home.signedInAs(member.name, text.role[member.role], chapter.name)}
        </p>
      </PlaceScreen>
      <OnboardingCard key={`${chapter.slug}:${member.id}`} result={steps} />
      <NotificationsCard refreshSteps={steps.refresh} refreshFeed={feed.refresh} />
      <FeedCard key={member.id} onboarded={finished} loaded={feed} />
    </>
  );
}
