import {
  newTeamSchema,
  teamLimits,
  type NewTeam as NewTeamAsked,
  type Team,
  type TeamRefused,
  type Teams,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type SubmitEvent } from 'react';
import { api, wasAnswered } from '../api';
import { NotLoaded } from '../ui/not-loaded';
import { directoryFocus } from '../ui/directory-focus';
import { VerifiedPanel } from '../ui/verified-panel';
import { TeamsWaiting } from './teams-waiting';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import { titleLink } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { useTeams } from './use-teams';

const words = text.teams;

/**
 * Starts a team, for a lead: its name and one line on what it is for. Not shown at once, because a
 * name can be refused: the button is under way until the server answers, and takes no second press
 * meanwhile. Created, the form is empty again with the keyboard on the name, for the next team.
 * Not created, the teams are asked for again (`onUnsure`): the name may be another's a moment ago,
 * and a create whose answer was lost may have been made, which the list then shows.
 */
function NewTeam({
  create: ask,
  onUnsure,
}: {
  /** Asks the server to start the team; its answer is kept by whoever hands this. */
  create: (team: NewTeamAsked) => Promise<Teams | TeamRefused | undefined>;
  onUnsure: () => void;
}) {
  const [typed, setTyped] = useState({ name: '', purpose: '' });
  const [wrong, setWrong] = useState<{ name?: string | undefined; purpose?: string | undefined }>(
    {},
  );
  const [sending, setSending] = useState(false);
  const fields = { name: useRef<HTMLInputElement>(null), purpose: useRef<HTMLInputElement>(null) };
  const showToast = useToast();
  const create = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    const { shape } = newTeamSchema;
    const found = {
      name: shape.name.safeParse(typed.name).success ? undefined : words.noName,
      purpose: shape.purpose.safeParse(typed.purpose).success ? undefined : words.noPurpose,
    };
    setWrong(found);
    if (found.name || found.purpose) {
      fields[found.name ? 'name' : 'purpose'].current?.focus();
      return;
    }
    setSending(true);
    ask(newTeamSchema.parse(typed))
      .then(
        (answer) => {
          if (!answer || !fields.name.current?.isConnected) return;
          if ('refused' in answer) {
            setWrong({ name: words.taken });
            fields.name.current?.focus();
            onUnsure();
            return;
          }
          if (
            fields.name.current.value === typed.name &&
            fields.purpose.current?.value === typed.purpose
          ) {
            setTyped({ name: '', purpose: '' });
            fields.name.current.focus();
          }
          showToast({ message: words.created });
        },
        (error: unknown) => {
          // No answer at all: the server may have made it.
          showToast({ message: wasAnswered(error) ? words.notCreated : words.noAnswer });
          onUnsure();
        },
      )
      .finally(() => {
        setSending(false);
      });
  };
  const typing = (field: 'name' | 'purpose') => ({
    ref: fields[field],
    value: typed[field],
    error: wrong[field],
    steady: true,
    onChange: (event: { target: { value: string } }) => {
      setTyped((before) => ({ ...before, [field]: event.target.value }));
    },
  });
  return (
    <form noValidate onSubmit={create} className="grid grid-cols-1 gap-16">
      <Field
        label={words.name}
        hint={words.nameHint(teamLimits.name)}
        maxLength={teamLimits.name}
        {...typing('name')}
      />
      <Field
        label={words.purpose}
        hint={words.purposeHint}
        maxLength={teamLimits.purpose}
        {...typing('purpose')}
      />
      <Button type="submit" loading={sending}>
        {words.create}
      </Button>
    </form>
  );
}

/** One team in the list: its name, which leads to it, what it is for, and who is in it. */
function TeamRow({ team, people }: { team: Team; people: Teams['people'] }) {
  const { chapter } = useMe();
  const coordinator = people.find(({ id }) => id === team.coordinator);
  const about = [
    coordinator ? words.coordinatedBy(coordinator.name) : words.noCoordinator,
    words.count(team.members.length),
    ...(team.asking?.length ? [words.askingCount(team.asking.length)] : []),
  ];
  return (
    <li className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0">
      <Link
        to="/$chapter/teams/$team"
        params={{ chapter: chapter.slug, team: team.id }}
        className={titleLink}
      >
        {team.name}
      </Link>
      <p className="text-body wrap-anywhere">{team.purpose}</p>
      <p className="text-body-sm break-words text-ink-soft">{about.join(' · ')}</p>
    </li>
  );
}

/**
 * `/<chapter>/teams`: the chapter's teams, for every member, each with what it is for and who is
 * in it, by name. A lead creates a team here; the one permissions function says who may, and the
 * server refuses anybody else whatever a screen shows.
 */
export function TeamsScreen() {
  const { chapter, member } = useMe();
  const { loaded, teams, write, reload } = useTeams(chapter.slug, member.id);
  const title = useTitleTakesKeyboard();
  return (
    <VerifiedPanel
      key={member.id}
      data={teams}
      ticket={loaded.guard.ticket}
      resolveFocus={directoryFocus}
      fallback={
        loaded.state === 'loading' ? (
          <TeamsWaiting />
        ) : (
          <Card>
            <NotLoaded says={words.notLoaded} retry={loaded.retry} />
          </Card>
        )
      }
    >
      {(current) => (
        <>
          <Card className="grid grid-cols-1 gap-24">
            <div className="grid grid-cols-1 gap-8">
              <h1
                {...title}
                data-directory-fallback
                tabIndex={-1}
                className="text-title sm:text-title-lg"
              >
                {words.title}
              </h1>
              <p className="text-body-sm text-ink-soft">{words.whatFor(chapter.name)}</p>
            </div>
            {current.mayManage && (
              <NewTeam
                create={(team) => write(() => api.startTeam(chapter.slug, team, member.id))}
                onUnsure={reload}
              />
            )}
          </Card>
          <Card>
            {current.teams.length === 0 && <EmptyState>{words.none}</EmptyState>}
            {current.teams.length > 0 && (
              <ul aria-label={words.title} className="grid grid-cols-1 divide-y divide-line">
                {current.teams.map((team) => (
                  <TeamRow key={team.id} team={team} people={current.people} />
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </VerifiedPanel>
  );
}
