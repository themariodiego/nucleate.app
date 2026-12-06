import { type Team, type TeamPerson } from '@nucleate/shared';
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { photoAt } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { Select } from '../ui/select';

const words = text.teams;

/**
 * A member in a list of a team: their photo, their name, what they are on it, and what can be
 * done. One action stands `beside` the name, at the row's end, so that a row is one line whatever
 * the width; two stand on one line under it. Every row of a list is drawn alike.
 */
export function PersonRow({
  person,
  note,
  beside = false,
  children,
}: {
  person: TeamPerson;
  note?: string | undefined;
  beside?: boolean;
  children?: ReactNode;
}) {
  const { chapter } = useMe();
  // Beside the name, a quiet button's own padding is the gap, and it reaches through the card's
  // padding on a phone (20, `-mr-card`) to the card's edge, its word 4 pixels inside the row, and
  // 16 into it from 480 pixels, where the card's padding is 32; the photo stands
  // 8 from the name. At 320 that keeps a two-word name of about 114 pixels on one line.
  const shape = beside ? 'flex items-center' : 'grid grid-cols-1 gap-8';
  // Its keyboard ring is drawn inside its edge, as the bar's are, so that on a phone, where the
  // button reaches the card's edge, the ring stays inside the card.
  const actions = beside
    ? '-mr-16 shrink-0 max-sm:-mr-card *:focus-visible:-outline-offset-2'
    : 'flex flex-wrap gap-8';
  return (
    <li className={`${shape} py-12 first:pt-0 last:pb-0`}>
      <div className={`flex min-w-0 flex-1 items-center ${beside ? 'gap-8' : 'gap-12'}`}>
        <Avatar size="small" name={person.name} src={photoAt(chapter.slug, person.photo)} alt="" />
        <div className="grid min-w-0 grid-cols-1">
          <span className="wrap-anywhere">{person.name}</span>
          {note && <span className="text-body-sm text-ink-soft">{note}</span>}
        </div>
      </div>
      {children && <div className={actions}>{children}</div>}
    </li>
  );
}

/** A list of a team's people under its heading, which takes the keyboard when the last row leaves. */
export function PeopleCard({
  title,
  heading,
  children,
}: {
  title: string;
  heading: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Card className="grid grid-cols-1 gap-16">
      <h2
        data-directory-fallback={title === words.members || undefined}
        id={id}
        ref={heading}
        tabIndex={-1}
        className="text-title-sm"
      >
        {title}
      </h2>
      {children}
    </Card>
  );
}

/**
 * Where the member stands with the team, said as it changes, and the one thing they can do about
 * it. Whatever takes the place of the control that has the keyboard, after a press, a refusal or
 * somebody else's change, takes the keyboard (`KeyboardPlace`).
 */
export function Standing({
  team,
  lead,
  onAsk,
  onLeave,
}: {
  team: Team;
  lead: boolean;
  onAsk: () => void;
  onLeave: () => void;
}) {
  const { member } = useMe();
  const onIt = team.members.includes(member.id);
  // A lead adds people, themselves among them: asking is for everybody else.
  const mayAsk = !onIt && team.request !== 'asked' && !lead;
  const notOnIt = lead ? words.leadNotOnIt : null;
  const said = onIt ? words.onIt : team.request ? words[team.request] : notOnIt;
  return (
    <KeyboardPlace>
      <div className="grid grid-cols-1 justify-items-start gap-16">
        <p
          tabIndex={-1}
          role="status"
          data-member-focus={!mayAsk && !onIt ? 'team-standing' : undefined}
          aria-label={words.standing}
          className="text-body-sm text-ink-soft empty:hidden"
        >
          {said}
        </p>
        {mayAsk && (
          <Button data-member-focus="team-standing" {...oncePerGesture(onAsk)}>
            {words.ask}
          </Button>
        )}
        {onIt && (
          <Button
            data-member-focus="team-standing"
            variant="secondary"
            {...oncePerGesture(onLeave)}
          >
            {words.leave}
          </Button>
        )}
      </div>
    </KeyboardPlace>
  );
}

/**
 * Chooses one member and does something with them, for a lead: adding somebody who is not on the
 * team, or naming the team coordinator among its members. The select takes the card's width at
 * every size, which is a form's column on a computer too, so that the longest name can be read in
 * it; its button stands under it. A press with nothing new chosen goes to the select.
 */
export function ChooseMember({
  label,
  choices,
  chosenFirst = '',
  action,
  onChoose,
}: {
  label: string;
  choices: TeamPerson[];
  /** Who is chosen when it is drawn: nobody, or the team coordinator who is named already. */
  chosenFirst?: string;
  action: string;
  /** Does something with the member chosen; `false` says it did not, and the choice stays. */
  onChoose: (id: string) => unknown;
}) {
  // Keep an eligible unsaved nomination when the verified roster or incumbent changes.
  const [draft, setDraft] = useState<string>();
  const eligible = draft === '' || choices.some((option) => option.id === draft);
  if (draft !== undefined && (!eligible || draft === chosenFirst)) setDraft(undefined);
  const chosen = eligible ? (draft ?? chosenFirst) : chosenFirst;
  const select = useRef<HTMLSelectElement>(null);
  const id = useId();
  const options = {
    '': words.chooseMember,
    ...Object.fromEntries(choices.map(({ id: one, name }) => [one, name])),
  };
  return (
    <div className="grid grid-cols-1 gap-8">
      <label htmlFor={id} className="text-body-sm">
        {label}
      </label>
      <div className="grid grid-cols-1 justify-items-start gap-8">
        <div className="grid w-full min-w-0">
          <Select
            id={id}
            ref={select}
            label={label}
            options={options}
            value={chosen}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
        </div>
        <Button
          variant="secondary"
          dense
          onClick={() => {
            if (!chosen || chosen === chosenFirst) {
              select.current?.focus();
              return;
            }
            if (onChoose(chosen) === false) return;
            if (!chosenFirst) setDraft(undefined);
          }}
        >
          {action}
        </Button>
      </div>
    </div>
  );
}
