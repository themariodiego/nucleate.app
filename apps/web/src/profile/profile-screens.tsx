import type { Me, OwnProfile } from '@nucleate/shared';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useContext, type ReactNode } from 'react';
import { api, photoAt, useAnswer } from '../api';
import { CouldNotLoadNotice, NothingHere, Notice, SignOut } from '../home-screen';
import { Bar } from '../ui/skeleton';
import { KeepMe, useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Tag } from '../ui/tag';
import { Page } from '../ui/page';
import { ProfileForm } from './profile-form';

const words = text.profile;

/** The card a profile's form stands in: a title, a line or two under it, and the form. */
function FormCard({
  title,
  children,
  form,
}: {
  title: string;
  children: ReactNode;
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

/**
 * The step before Home on a member's first sign-in in a chapter, while they have no name there:
 * who they are signed in as, which is their own email until then, and the profile's form, of
 * which only the name is needed. Nobody is held here: Sign out is on it, and the step comes back
 * at the next visit until a name is saved.
 */
export function FirstSignIn({
  me: { chapter, member },
  onSaved,
}: {
  me: Me;
  onSaved: (saved: OwnProfile) => void;
}) {
  return (
    <Page>
      <FormCard
        title={words.welcome(chapter.name)}
        form={
          <ProfileForm chapter={chapter} member={member} first onSaved={onSaved}>
            <SignOut />
          </ProfileForm>
        }
      >
        <p className="text-body break-words">
          {text.home.signedInAs(member.email, text.role[member.role], chapter.name)}
        </p>
        <p className="text-body-sm text-ink-soft">{words.whoYouAre(chapter.name)}</p>
      </FormCard>
    </Page>
  );
}

/** `/<chapter>/profile`: a member's own profile in that chapter, to change whenever they like. */
export function ProfileScreen() {
  const { chapter, member } = useMe();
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
  <Card aria-busy>
    <div aria-hidden className="grid grid-cols-1 justify-items-start gap-16">
      <span className="size-96 rounded-control bg-line" />
      <h1 className="text-title sm:text-title-lg">
        <Bar>{text.home.title}</Bar>
      </h1>
    </div>
    <p className="sr-only">{text.load.waiting}</p>
  </Card>
);

/**
 * Nobody this person can see, at a member's page, the same card for every case. Outside the
 * chapter's shell, for somebody who is not a member there, with the way to their own chapter; inside
 * it, beside the rail, which is the way on there.
 */
export const nobodyHere = (
  <NothingHere title={text.person.nobody} says={text.person.checkAddress} />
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
export function PersonScreen({ id }: { id: string }) {
  const { chapter } = useMe();
  const asked = useAnswer(() => api.person(chapter.slug, id));
  const title = useTitleTakesKeyboard();
  const words = text.person;
  if (asked.state === 'loading') return personWaiting;
  if (asked.state === 'refused' && asked.refusal === 'failed') {
    return (
      <Card>
        <CouldNotLoadNotice retry={asked.retry} />
      </Card>
    );
  }
  // A member with no name yet, nobody and another chapter's address: one card for all three.
  if (asked.state === 'refused') return nobodyInChapter;
  const person = asked.data;
  return (
    <Card className="grid grid-cols-1 gap-24">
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
