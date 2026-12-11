import {
  whoMay,
  type Me,
  type MemberAction,
  type ReviewAction,
  type RoleAction,
} from '@nucleate/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Notice } from '../home-screen';
import { goalWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { inSentence } from '../ui/title-link';
import { useMe, useTitleTakesKeyboard } from './chapter';
import type { Place } from './navigation';

/** A place that has nothing of its own yet. Board, Focus, Rank, Events and Playbooks have content of their own. */
type EmptyPlace = Exclude<Place, 'board' | 'focus' | 'rank' | 'playbooks' | 'events'>;

/**
 * A place's card while the place has nothing of its own yet: its name, what `children` add, what
 * will appear there and one first step. It is drawn the same while the chapter is asked who the
 * member is, unseen, so that nothing moves when the answer comes (`chapter-shell.tsx`).
 */
export function PlaceCard({
  place,
  done = false,
  children,
  onFirstStep,
}: {
  place: EmptyPlace;
  /** The member has taken the first step before: it is offered as a change. */
  done?: boolean;
  children?: ReactNode;
  onFirstStep: () => void;
}) {
  const words = text.places[place];
  const [add, change] = words.firstStep;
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
            {done ? change : add}
          </Button>
        }
      >
        {words.toCome}
      </EmptyState>
    </Card>
  );
}

type Member = Me['member'];
/** The part of the profile each place's first step leads to, and whether the member has filled it. */
const firstSteps: Record<EmptyPlace, [part: string, done: (member: Member) => boolean]> = {
  home: ['line', ({ line }) => line !== ''],
  growth: ['wants', ({ wants }) => wants.length > 0],
};

/**
 * A place of a chapter, for one of its members. Each first step today is a part of their profile,
 * which it opens with the keyboard on that part.
 */
export function PlaceScreen({ place, children }: { place: EmptyPlace; children?: ReactNode }) {
  const { chapter, member } = useMe();
  const navigate = useNavigate();
  const [part, done] = firstSteps[place];
  const toProfile = () => {
    void navigate({ to: '/$chapter/profile', params: { chapter: chapter.slug }, hash: part });
  };
  return (
    <PlaceCard place={place} done={done(member)} onFirstStep={toProfile}>
      {children}
      {place === 'growth' && (
        <Link
          to="/$chapter/growth/goals"
          params={{ chapter: chapter.slug }}
          state={{ pressed: true }}
          className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
        >
          {goalWords.fromGrowth}
        </Link>
      )}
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
export function NotForYourRole({
  action,
  saidByTheServer = false,
  takesKeyboard = false,
}: {
  /**
   * Never an action asked of one team: a team's page is for everybody, and who may answer its
   * requests is its team coordinator as well as a lead, which no role says. Nor one asked of a
   * comment, which is its author's whatever their role: no page is for that.
   */
  action: RoleAction | ReviewAction | MemberAction;
  /** The server refused what the shell let through: the role the shell knows is no longer true. */
  saidByTheServer?: boolean;
  /** The title takes the keyboard: the control it was on went with the page it stood on. */
  takesKeyboard?: boolean;
}) {
  const { member, chapter } = useMe();
  const words = text.forRole;
  const who = whoMay(action);
  return (
    <Card>
      <Notice
        title={words.title(and.format(who.map((role) => words.roles[role])))}
        takesKeyboard={takesKeyboard}
      >
        <p className="text-body-sm text-ink-soft">
          {words.only(
            or.format(who.map((role) => text.role[role])),
            chapter.name,
            words.to[action],
          )}
          {!saidByTheServer && ` ${words.youAre(text.role[member.role])}`}
        </p>
      </Notice>
    </Card>
  );
}
