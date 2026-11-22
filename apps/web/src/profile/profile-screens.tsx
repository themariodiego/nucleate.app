import type { Me, OwnProfile } from '@nucleate/shared';
import type { ReactNode } from 'react';
import { api, photoAt, useAnswer } from '../api';
import {
  Bar,
  ChapterScreen,
  CouldNotLoad,
  NothingHere,
  SignOut,
  useTitleTakesKeyboard,
} from '../home-screen';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Centred } from '../ui/centred';
import { Page } from '../ui/page';
import { ProfileForm } from './profile-form';

const words = text.profile;
const toHome = (chapter: string) => () => {
  location.assign(`/${chapter}/home`);
};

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

/** While a profile is on its way: the logo, and the first card with a bar for its title and its line. */
const waiting = (
  <Page busy>
    <div aria-hidden>
      <FormCard title="" form={<div className="h-control rounded-control bg-line" />}>
        <p className="text-body-sm">
          <Bar>{words.whatFor('')}</Bar>
        </p>
      </FormCard>
    </div>
  </Page>
);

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
export function ProfileScreen({ chapter }: { chapter: string }) {
  return (
    <ChapterScreen chapter={chapter} waiting={waiting}>
      {({ chapter: ours, member }) => (
        <Page>
          <FormCard
            title={words.title}
            form={
              <ProfileForm chapter={ours} member={member} onSaved={() => undefined}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    location.assign(`/${chapter}/people/${member.id}`);
                  }}
                >
                  {words.asOthersSee}
                </Button>
              </ProfileForm>
            }
          >
            <p className="text-body-sm text-ink-soft">{words.whatFor(ours.name)}</p>
          </FormCard>
          <Button variant="quiet" onClick={toHome(chapter)}>
            {text.invitations.toHome}
          </Button>
        </Page>
      )}
    </ChapterScreen>
  );
}

/** One part of a person's profile, under its name, where they said something. */
function Said({ label, children }: { label: string; children: string }) {
  if (!children) return null;
  return (
    <div className="grid grid-cols-1 gap-4">
      <dt className="text-body-sm text-ink-soft">{label}</dt>
      <dd className="text-body break-words">{children}</dd>
    </div>
  );
}

/** A person's card while it is on its way: their round photo, and a bar where their name will be. */
const personWaiting = (
  <Centred busy>
    <div aria-hidden className="grid grid-cols-1 justify-items-start gap-16">
      <span className="size-96 rounded-control bg-line" />
      <h1 className="text-title sm:text-title-lg">
        <Bar>{text.home.title}</Bar>
      </h1>
    </div>
  </Centred>
);

/** A member of the chapter as its members see them, once the person who asks is known to be one. */
function Person({ chapter, id }: { chapter: Me['chapter']; id: string }) {
  const asked = useAnswer(() => api.person(chapter.slug, id));
  const title = useTitleTakesKeyboard();
  const words = text.person;
  if (asked.state === 'loading') return personWaiting;
  if (asked.state === 'refused' && asked.refusal === 'failed') {
    return <CouldNotLoad retry={asked.retry} />;
  }
  // A member with no name yet, or nobody, is answered as a chapter not theirs is: nothing here.
  if (asked.state === 'refused') return <NothingHere />;
  const person = asked.data;
  return (
    <Centred>
      <div className="grid grid-cols-1 gap-24">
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
            {person.line && <p className="text-body break-words">{person.line}</p>}
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-16">
          <Said label={words.work}>{person.work}</Said>
          <Said label={words.skills}>{person.skills.join(', ')}</Said>
          <Said label={words.wants}>{person.wants.join(', ')}</Said>
          <Said label={words.email}>{person.email ?? ''}</Said>
        </dl>
        <Button onClick={toHome(chapter.slug)}>{text.invitations.toHome}</Button>
      </div>
    </Centred>
  );
}

/** `/<chapter>/people/<id>`: another member, for the members of that chapter and nobody else. */
export function PersonScreen({ chapter, id }: { chapter: string; id: string }) {
  return (
    <ChapterScreen chapter={chapter} waiting={personWaiting}>
      {({ chapter: ours }) => <Person chapter={ours} id={id} />}
    </ChapterScreen>
  );
}
