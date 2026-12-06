import { type Team, type TeamPerson, type Teams } from '@nucleate/shared';
import { useRef, type RefObject } from 'react';
import { api } from '../api';
import { CouldNotLoadNotice, Notice } from '../home-screen';
import { TeamsWaiting } from './teams-waiting';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { keyboardToNeighbourOf, oncePerGesture } from '../ui/keyboard';
import { directoryFocus } from '../ui/directory-focus';
import { VerifiedPanel } from '../ui/verified-panel';
import { KeyboardPlace } from '../ui/keyboard-place';
import { ChooseMember, PeopleCard, PersonRow, Standing } from './team-parts';
import { onTeam, useTeams } from './use-teams';

const words = text.teams;

/** The ids of `people` among `ids`, in the order of `people`, which is by name. */
const inOrder = (people: TeamPerson[], ids: string[]) =>
  people.filter(({ id }) => ids.includes(id)).map(({ id }) => id);

/**
 * `/<chapter>/teams/<id>`: one team, for every member of the chapter: what it is for, its team
 * coordinator and its members, by name and photo. A member asks to join it, or leaves it. A lead
 * adds and removes members and names the team coordinator; a lead or the team coordinator answers
 * who asks to join. Each change shows at once and is taken back with a toast if the server refuses.
 */
export function TeamScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const { loaded, teams, change } = useTeams(chapter.slug, member.id);
  return (
    <VerifiedPanel
      key={member.id}
      data={teams}
      ticket={loaded.guard.ticket}
      resolveFocus={directoryFocus}
      fallback={
        loaded.state === 'loading' ? (
          <TeamsWaiting detail />
        ) : (
          <Card>
            <CouldNotLoadNotice retry={loaded.retry} />
          </Card>
        )
      }
    >
      {(current) => <TeamDirectory id={id} teams={current} change={change} />}
    </VerifiedPanel>
  );
}

function TeamDirectory({
  id,
  teams,
  change,
}: {
  id: string;
  teams: Teams;
  change: ReturnType<typeof useTeams>['change'];
}) {
  const { chapter, member } = useMe();
  const title = useTitleTakesKeyboard();
  const [membersHeading, askingHeading] = [
    useRef<HTMLHeadingElement>(null),
    useRef<HTMLHeadingElement>(null),
  ];
  const team = teams.teams.find((one) => one.id === id);
  if (!team) {
    return (
      <Card>
        <Notice title={words.noTeam}>
          <p className="text-body-sm text-ink-soft">{text.shell.choosePlace}</p>
        </Notice>
      </Card>
    );
  }
  const lead = teams.mayManage;
  const person = (one: string) => teams.people.find(({ id: who }) => who === one);
  // The team coordinator first, and only while on the team: nobody else is ever marked so.
  const coordinator =
    team.coordinator && team.members.includes(team.coordinator) ? team.coordinator : null;
  const ordered = [coordinator ?? '', ...team.members.filter((one) => one !== coordinator)];
  const shown = ordered.flatMap((one) => person(one) ?? []);
  const others = teams.people.filter(({ id: one }) => !team.members.includes(one));
  const asking = team.asking?.flatMap((one) => person(one) ?? []) ?? [];

  const slug = chapter.slug;
  const edit = (to: (now: Team) => Team) => onTeam(team.id, to);
  const without = (one: string) => (now: Team) => ({
    ...now,
    members: now.members.filter((other) => other !== one),
    coordinator: now.coordinator === one ? null : now.coordinator,
  });
  const withIt = (one: string) => (now: Team) => ({
    ...now,
    members: inOrder(teams.people, [...now.members, one]),
  });
  /** The pressed button leaves with its row: the keyboard goes to the row after it, or the heading. */
  const rowLeaves = (pressed: HTMLElement, heading: RefObject<HTMLHeadingElement | null>) => {
    if (!keyboardToNeighbourOf(pressed)) heading.current?.focus();
  };
  const onThisTeam = (
    key: string,
    allowed: (row: Team, roster: Teams, mayHaveChanged: boolean) => boolean,
  ) => ({
    key,
    eligible: (roster: Teams, mayHaveChanged: boolean) => {
      const row = roster.teams.find((one) => one.id === team.id);
      return Boolean(row && allowed(row, roster, mayHaveChanged));
    },
  });
  const ask = () => {
    change(
      edit((now) => ({ ...now, request: 'asked' })),
      () => api.askToJoin(slug, team.id, member.id),
      words.askedToJoin,
      onThisTeam(
        member.id,
        (row, roster, mayHaveChanged) =>
          !roster.mayManage &&
          !row.members.includes(member.id) &&
          (mayHaveChanged || row.request !== 'asked'),
      ),
    );
  };
  const leave = () => {
    change(
      edit(without(member.id)),
      () => api.removeFromTeam(slug, team.id, member.id, member.id),
      words.left,
      onThisTeam(
        member.id,
        (row, _roster, mayHaveChanged) => mayHaveChanged || row.members.includes(member.id),
      ),
    );
  };
  const answer = (one: string, accept: boolean) => (pressed: HTMLElement) => {
    // The last request leaves with its card: the keyboard goes to the members it may have joined.
    rowLeaves(pressed, asking.length > 1 ? askingHeading : membersHeading);
    const answered = (now: Team) => ({
      ...now,
      asking: now.asking?.filter((other) => other !== one),
    });
    const made = accept ? (now: Team) => withIt(one)(answered(now)) : answered;
    const done = accept ? words.accepted : words.declinedIt;
    change(
      edit(made),
      () => api.answerRequest(slug, team.id, one, accept, member.id),
      done,
      onThisTeam(
        one,
        (row, _roster, mayHaveChanged) =>
          row.asking !== undefined && (mayHaveChanged || row.asking.includes(one)),
      ),
    );
  };

  return (
    <>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...title} className="text-title wrap-anywhere sm:text-title-lg">
            {team.name}
          </h1>
          <p className="text-body wrap-anywhere">{team.purpose}</p>
        </div>
        <Standing team={team} lead={lead} onAsk={ask} onLeave={leave} />
      </Card>
      {/* While somebody asks to join, who may answer sees them first. */}
      {asking.length > 0 && (
        <PeopleCard title={words.asking} heading={askingHeading}>
          <ul aria-label={words.asking} className="grid grid-cols-1 divide-y divide-line">
            {asking.map((one) => (
              <PersonRow key={one.id} person={one}>
                <Button
                  variant="secondary"
                  dense
                  aria-label={words.acceptNamed(one.name)}
                  {...oncePerGesture(answer(one.id, true))}
                >
                  {words.accept}
                </Button>
                <Button
                  variant="quiet"
                  dense
                  aria-label={words.declineNamed(one.name)}
                  {...oncePerGesture(answer(one.id, false))}
                >
                  {words.decline}
                </Button>
              </PersonRow>
            ))}
          </ul>
        </PeopleCard>
      )}
      <PeopleCard title={words.members} heading={membersHeading}>
        {lead && (
          // The form gives way to a sentence once everybody is on the team, and comes back when
          // that add is refused: whichever stands here takes the keyboard (`KeyboardPlace`).
          <KeyboardPlace>
            {others.length > 0 ? (
              <ChooseMember
                label={words.toAdd}
                choices={others}
                action={words.add}
                onChoose={(one) => {
                  change(
                    edit(withIt(one)),
                    () => api.addToTeam(slug, team.id, one, member.id),
                    words.added,
                    onThisTeam(
                      one,
                      (row, roster, mayHaveChanged) =>
                        roster.mayManage &&
                        roster.people.some((person) => person.id === one) &&
                        (mayHaveChanged || !row.members.includes(one)),
                    ),
                  );
                }}
              />
            ) : (
              <p tabIndex={-1} className="text-body-sm text-ink-soft">
                {words.everybodyOnIt(chapter.name)}
              </p>
            )}
          </KeyboardPlace>
        )}
        {lead && shown.length > 0 && (
          <ChooseMember
            label={words.teamCoordinator}
            choices={shown}
            chosenFirst={coordinator ?? ''}
            action={words.nameCoordinator}
            onChoose={(one) => {
              const named = edit((now) => ({ ...now, coordinator: one }));
              const asked = () => api.nameTeamCoordinator(slug, team.id, one, member.id);
              change(
                named,
                asked,
                words.coordinatorNamed,
                onThisTeam(
                  'coordinator',
                  (row, roster) => roster.mayManage && row.members.includes(one),
                ),
              );
            }}
          />
        )}
        {shown.length === 0 && <EmptyState>{words.nobodyOnIt}</EmptyState>}
        {shown.length > 0 && (
          <ul aria-label={words.members} className="grid grid-cols-1 divide-y divide-line">
            {shown.map((one) => (
              <PersonRow
                key={one.id}
                person={one}
                note={one.id === coordinator ? words.teamCoordinator : undefined}
                beside
              >
                {lead && (
                  <Button
                    variant="quiet"
                    dense
                    aria-label={words.removeNamed(one.name)}
                    {...oncePerGesture((pressed) => {
                      rowLeaves(pressed, membersHeading);
                      const asked = () => api.removeFromTeam(slug, team.id, one.id, member.id);
                      change(
                        edit(without(one.id)),
                        asked,
                        words.removed,
                        onThisTeam(
                          one.id,
                          (row, roster, mayHaveChanged) =>
                            roster.mayManage && (mayHaveChanged || row.members.includes(one.id)),
                        ),
                      );
                    })}
                  >
                    {words.remove}
                  </Button>
                )}
              </PersonRow>
            ))}
          </ul>
        )}
      </PeopleCard>
    </>
  );
}
