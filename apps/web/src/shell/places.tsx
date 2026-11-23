import { whoMay, type Action } from '@nucleate/shared';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Notice } from '../home-screen';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { useMe, useTitleTakesKeyboard } from './chapter';
import type { Place } from './navigation';

/**
 * A place's card while the place has nothing of its own yet: its name, what `children` add, what
 * will appear there and one first step. It is drawn the same while the chapter is asked who the
 * member is, unseen, so that nothing moves when the answer comes (`chapter-shell.tsx`).
 */
export function PlaceCard({
  place,
  children,
  onFirstStep,
}: {
  place: Place;
  children?: ReactNode;
  onFirstStep: () => void;
}) {
  const words = text.places[place];
  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h1 {...useTitleTakesKeyboard()} className="text-title sm:text-title-lg">
          {words.name}
        </h1>
        {children}
      </div>
      <EmptyState
        action={
          <Button variant="secondary" onClick={onFirstStep}>
            {words.firstStep}
          </Button>
        }
      >
        {words.toCome}
      </EmptyState>
    </Card>
  );
}

/** A place of a chapter, for one of its members. Each first step today is a part of their profile. */
export function PlaceScreen({ place, children }: { place: Place; children?: ReactNode }) {
  const { chapter } = useMe();
  const navigate = useNavigate();
  const toProfile = () => {
    void navigate({ to: '/$chapter/profile', params: { chapter: chapter.slug } });
  };
  return (
    <PlaceCard place={place} onFirstStep={toProfile}>
      {children}
    </PlaceCard>
  );
}

/** An address inside a chapter that is none of its pages. The rail beside it is the way on. */
export function NoPageHere() {
  return (
    <Card>
      <Notice title={text.shell.noPage}>
        <p className="text-body-sm text-ink-soft">{text.shell.choosePlace}</p>
      </Notice>
    </Card>
  );
}

const and = new Intl.ListFormat('en', { type: 'conjunction' });
const or = new Intl.ListFormat('en', { type: 'disjunction' });

/**
 * What a member finds at a page that is not for their role: whose page it is, who may do what it
 * is for, and what they are, in plain words and without an error. All three come from the one
 * permissions function. The rail beside it is the way on.
 */
export function NotForYourRole({ action }: { action: Action }) {
  const { member, chapter } = useMe();
  const words = text.forRole;
  const who = whoMay(action);
  return (
    <Card>
      <Notice title={words.title(and.format(who.map((role) => words.roles[role])))}>
        <p className="text-body-sm text-ink-soft">
          {words.only(
            or.format(who.map((role) => text.role[role])),
            chapter.name,
            words.to[action],
            text.role[member.role],
          )}
        </p>
      </Notice>
    </Card>
  );
}
