import { can, type Team, type TeamPerson } from '@nucleate/shared';
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { photoAt } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture } from '../ui/keyboard';
import { Select } from '../ui/select';

const words = text.teams;

/** A member in a list of a team: their photo, their name, what they are on it, and what can be done. */
export function PersonRow({
  person,
  note,
  children,
}: {
  person: TeamPerson;
  note?: string | undefined;
  children?: ReactNode;
}) {
  const { chapter } = useMe();
  return (
    // What can be done stands under the name, on every row alike, whatever room the name leaves.
    <li className="grid grid-cols-1 gap-8 py-12 first:pt-0 last:pb-0">
      <div className="flex min-w-0 items-center gap-12">
        <Avatar size="small" name={person.name} src={photoAt(chapter.slug, person.photo)} alt="" />
        <div className="grid min-w-0 grid-cols-1">
          <span className="wrap-anywhere">{person.name}</span>
          {note && <span className="text-body-sm text-ink-soft">{note}</span>}
        </div>
      </div>
      {children && <div className="flex flex-wrap gap-8">{children}</div>}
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
      <h2 id={id} ref={heading} tabIndex={-1} className="text-title-sm">
        {title}
      </h2>
      {children}
    </Card>
  );
}

/** Where the member stands with the team, said as it changes, and the one thing they can do about it. */
export function Standing({
  team,
  onAsk,
  onLeave,
}: {
  team: Team;
  onAsk: () => void;
  onLeave: () => void;
}) {
  const { member } = useMe();
  const onIt = team.members.includes(member.id);
  // A lead adds people, themselves among them: asking is for everybody else.
  const lead = can(member, 'manage-teams');
  const mayAsk = !onIt && team.request !== 'asked' && !lead;
  const notOnIt = lead ? words.leadNotOnIt : null;
  const said = onIt ? words.onIt : team.request ? words[team.request] : notOnIt;
  return (
    <div className="grid grid-cols-1 justify-items-start gap-16">
      <p
        role="status"
        aria-label={words.standing}
        className="text-body-sm text-ink-soft empty:hidden"
      >
        {said}
      </p>
      {mayAsk && <Button {...oncePerGesture(onAsk)}>{words.ask}</Button>}
      {onIt && (
        <Button variant="secondary" {...oncePerGesture(onLeave)}>
          {words.leave}
        </Button>
      )}
    </div>
  );
}

/** Adds a member of the chapter who is not on the team, for a lead: one at a time, from a list. */
export function AddMember({
  others,
  onAdd,
}: {
  others: TeamPerson[];
  onAdd: (id: string) => void;
}) {
  const { chapter } = useMe();
  const [chosen, setChosen] = useState('');
  const select = useRef<HTMLSelectElement>(null);
  const id = useId();
  if (others.length === 0) {
    return <p className="text-body-sm text-ink-soft">{words.everybodyOnIt(chapter.name)}</p>;
  }
  const options = {
    '': words.chooseMember,
    ...Object.fromEntries(others.map(({ id, name }) => [id, name])),
  };
  return (
    // On a phone the select takes the card's whole width, so that the longest name can be read in
    // it, with the button under it; from 480 pixels the two stand in one row.
    <div className="grid grid-cols-1 gap-8">
      <label htmlFor={id} className="text-body-sm">
        {words.toAdd}
      </label>
      <div className="grid grid-cols-1 justify-items-start gap-8 sm:flex">
        <div className="grid w-full min-w-0 sm:flex-1">
          <Select
            id={id}
            ref={select}
            label={words.toAdd}
            options={options}
            value={chosen}
            onChange={(event) => {
              setChosen(event.target.value);
            }}
          />
        </div>
        <Button
          variant="secondary"
          dense
          onClick={() => {
            if (!chosen) {
              select.current?.focus();
              return;
            }
            onAdd(chosen);
            setChosen('');
          }}
        >
          {words.add}
        </Button>
      </div>
    </div>
  );
}
