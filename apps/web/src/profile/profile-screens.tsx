import type { Me, OwnProfile, Person } from '@nucleate/shared';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useCallback, useContext, type ReactNode, type RefObject } from 'react';
import { api, photoAt, refusalOf, useLive } from '../api';
import { Notice, SignOut } from '../home-screen';
import { Bar } from '../ui/skeleton';
import { ShellProfile } from '../shell/profile-visit';
import { KeepMe, useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Tag } from '../ui/tag';
import { Page } from '../ui/page';
import { ProfileForm } from './profile-form';
import { ProgressCard } from './progress-card';
import { ClaudeCard } from './claude-card';
import { InstallCard } from './install-card';
import { YourDataCard } from './your-data-card';
import { ReleasesCard } from './releases-card';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { VerifiedPanel } from '../ui/verified-panel';
import { useRecipient } from '../notifications/use-recipient';
import { recipientDenied } from '../notifications/recipient-check';
import { FirstSignInWaiting, WelcomeDetails } from './first-sign-in-waiting';
import {
  ReadingWait,
  useReadingAttach,
  useReadingTitle,
  type useReadingLayout,
} from '../ui/reading-card';
import { useTabMember } from '../use-tab-member';

const words = text.profile;

/** The card a profile's form stands in: a title, a line or two under it, and the form. */
function FormCard({
  title,
  children,
  form,
}: {
  title: string;
  children?: ReactNode;
  form: ReactNode;
}) {
  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h1 {...useTitleTakesKeyboard()} className="text-title break-words sm:text-title-lg">
          {title}
        </h1>
        {children}
      </div>
      {form}
    </Card>
  );
}

function ProfileAccess({
  me,
  first,
  children,
}: {
  me: Me;
  first?: boolean;
  children: (verified: Me, recheck: () => void) => ReactNode;
}) {
  const profile = useContext(ShellProfile);
  const { state, guard } = useRecipient(
    me.chapter.slug,
    me.member.id,
    profile.read,
    profile.forget,
  );
  const waiting = first ? (
    <FirstSignInWaiting />
  ) : (
    <Card aria-busy>
      <p role="status">{text.load.waiting}</p>
    </Card>
  );
  const recovery =
    state.kind === 'changed' ? (
      <MemberChanged />
    ) : state.kind === 'refused' ? (
      recipientDenied(state.error) ? (
        <MemberChanged error={state.error} />
      ) : (
        <NotLoaded says={text.load.failed} retry={guard.check} announce />
      )
    ) : null;
  const fallback = recovery ? (
    first ? (
      <Page>
        <FormCard title={words.welcome()} form={recovery} />
      </Page>
    ) : (
      <FormCard title={words.title} form={recovery} />
    )
  ) : (
    waiting
  );
  return (
    <VerifiedPanel
      data={state.kind === 'ready' ? state.data : undefined}
      fallback={fallback}
      recovery={state.kind === 'changed' || state.kind === 'refused'}
      ticket={guard.ticket}
    >
      {(verified) => children(verified, guard.check)}
    </VerifiedPanel>
  );
}

/**
 * The step before Home on a member's first sign-in in a chapter, while they have no name there:
 * who they are signed in as, which is their own email until then, and the profile's form, of
 * which only the name is needed. Nobody is held here: Sign out is on it, and the step comes back
 * at the next visit until a name is saved.
 */
export function FirstSignIn({ me, onSaved }: { me: Me; onSaved: (saved: OwnProfile) => void }) {
  // The shell bell subscribes once the member is named. Welcome needs that protection too.
  useLive(me.chapter.slug, { onEvent: () => undefined, onReopen: () => undefined });
  return (
    <ProfileAccess key={me.member.id} me={me} first>
      {({ chapter, member }) => (
        <Page>
          <FormCard
            title={words.welcome(chapter.name)}
            form={
              <ProfileForm chapter={chapter} member={member} first onSaved={onSaved}>
                <SignOut />
              </ProfileForm>
            }
          >
            <WelcomeDetails chapter={chapter} member={member} />
          </FormCard>
        </Page>
      )}
    </ProfileAccess>
  );
}

/**
 * `/<chapter>/profile`: a member's own profile in that chapter, to change whenever they like, and
 * under it their own progress (story 8.3).
 */
export function ProfileScreen() {
  const me = useMe();
  const { chapter, member } = me;
  const keep = useContext(KeepMe);
  const navigate = useNavigate();
  // A place's first step names a part of the form in the address: `#skills`.
  const start = useLocation({ select: ({ hash }) => hash });
  const asOthersSee = () => {
    void navigate({
      to: '/$chapter/people/$id',
      params: { chapter: chapter.slug, id: member.id },
    });
  };
  return (
    <ProfileAccess key={member.id} me={me}>
      {({ chapter, member }, recheck) => (
        <>
          <FormCard
            title={words.title}
            form={
              <ProfileForm chapter={chapter} member={member} start={start} onSaved={keep}>
                <Button variant="secondary" onClick={asOthersSee}>
                  {words.asOthersSee}
                </Button>
              </ProfileForm>
            }
          >
            <p className="text-body-sm text-ink-soft">{words.whatFor(chapter.name)}</p>
          </FormCard>
          {/* The member's own progress, under what others see of them: told to them alone. */}
          <ProgressCard />
          {/* The member's own Claude connector status and immediate disconnect (story 11.2). */}
          <ClaudeCard />
          {/* Optional browser install action and four-platform guide (story 12.1). */}
          <InstallCard />
          {/* The member's own data download, privacy page link, and account deletion (story 12.4). */}
          <YourDataCard chapter={chapter.slug} memberId={member.id} onMemberChanged={recheck} />
          {/* What's new link and default-OFF release notes email opt-in (story 12.3). */}
          <ReleasesCard />
        </>
      )}
    </ProfileAccess>
  );
}

/** One part of a person's profile, under its name, where they said something: words, or a list as tags. */
function Said({ label, children }: { label: string; children: string | string[] }) {
  if (children.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-4">
      <dt className="text-body-sm text-ink-soft">{label}</dt>
      {typeof children === 'string' ? (
        <dd className="text-body break-words">{children}</dd>
      ) : (
        <dd className="flex flex-wrap gap-4">
          {children.map((one) => (
            <Tag key={one}>{one}</Tag>
          ))}
        </dd>
      )}
    </div>
  );
}

/** A person's card while it is on its way: their round photo, and a bar where their name will be. */
const personWaiting = (
  <div aria-hidden className="grid grid-cols-1 justify-items-start gap-16">
    <span className="size-96 rounded-control bg-line" />
    <h1 className="text-title sm:text-title-lg">
      <Bar>{text.home.title}</Bar>
    </h1>
  </div>
);

const nobodyInChapter = (
  <Card>
    <Notice title={text.person.nobody}>
      <p className="text-body-sm text-ink-soft">{text.person.checkAddressHere}</p>
    </Notice>
  </Card>
);

/**
 * `/<chapter>/people/<id>`: another member of the chapter as its members see them, for the members
 * of that chapter and nobody else.
 */
export function PersonScreen({
  id,
  layout,
}: {
  id: string;
  layout: ReturnType<typeof useReadingLayout>;
}) {
  const { chapter, member } = useMe();
  const read = useCallback(
    async (slug: string, expected: string) => ({
      // A successful person response is bound to this viewer by the Worker.
      memberId: expected,
      data: await api.person(slug, id, expected),
    }),
    [id],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read, layout.measure);
  const recovery = state.kind === 'changed' || state.kind === 'refused';
  const onAttach = useReadingAttach(layout, recovery);
  const refused = state.kind === 'refused' ? refusalOf(state.error) : undefined;
  let fallback = <ReadingWait height={layout.height}>{personWaiting}</ReadingWait>;
  if (state.kind === 'changed' || refused === 'signed-out') {
    fallback = (
      <Card>
        <MemberChanged error={state.kind === 'refused' ? state.error : undefined} heading />
      </Card>
    );
  } else if (refused === 'failed') {
    fallback = (
      <Card>
        <Notice
          title={text.load.failed}
          action={
            <Button
              onClick={() => {
                layout.retry(guard.check);
              }}
            >
              {text.load.retry}
            </Button>
          }
        >
          <p className="text-body-sm text-ink-soft">{text.load.checkConnection}</p>
        </Notice>
      </Card>
    );
  } else if (refused) {
    fallback = nobodyInChapter;
  }
  return (
    <>
      <p role="status" className="sr-only">
        {state.kind === 'checking' ? text.load.waiting : refused === 'failed' && text.load.failed}
      </p>
      <VerifiedPanel
        data={state.kind === 'ready' ? state.data : undefined}
        ticket={guard.ticket}
        fallback={fallback}
        focusVersion={layout.failedRetries}
        recovery={recovery}
        onAttach={onAttach}
      >
        {(person) => <PersonCard person={person} card={layout.card} />}
      </VerifiedPanel>
    </>
  );
}

function PersonCard({ person, card }: { person: Person; card: RefObject<HTMLDivElement | null> }) {
  const { chapter } = useMe();
  const title = useReadingTitle();
  const words = text.person;
  return (
    <Card ref={card} className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 justify-items-start gap-16">
        <Avatar
          size="large"
          name={person.name}
          src={photoAt(chapter.slug, person.photo)}
          alt={words.photo(person.name)}
        />
        <div className="grid w-full grid-cols-1 gap-8">
          <h1 {...title} className="text-title break-words sm:text-title-lg">
            {person.name}
          </h1>
          {/* Told to a lead alone, who is told where memberships stand (answer A22). */}
          {person.status === 'removed' && (
            <p className="text-body text-ink-soft">{words.removed(chapter.name)}</p>
          )}
          {person.line && <p className="text-body break-words">{person.line}</p>}
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-16">
        <Said label={words.work}>{person.work}</Said>
        <Said label={words.skills}>{person.skills}</Said>
        <Said label={words.wants}>{person.wants}</Said>
        <Said label={words.email}>{person.email ?? ''}</Said>
      </dl>
    </Card>
  );
}
