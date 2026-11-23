import { isFoundBy, type Me, type Person } from '@nucleate/shared';
import { useState } from 'react';
import { api, photoAt, useAnswer } from '../api';
import { Bar, ChapterScreen, useTitleTakesKeyboard } from '../home-screen';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import { Page } from '../ui/page';
import { Tag } from '../ui/tag';

const words = text.people;

/** One person of the chapter: their photo, their name as the way to their page, their role, and their skills as tags. */
function Row({ chapter, person, isMe }: { chapter: string; person: Person; isMe: boolean }) {
  const { id, name, photo, role, status, skills } = person;
  const about = [text.roleName[role], status === 'paused' && words.paused, isMe && words.you];
  return (
    <li className="flex gap-16 py-16 first:pt-0 last:pb-0">
      <Avatar
        size="small"
        name={name}
        src={photoAt(chapter, photo)}
        alt={text.person.photo(name)}
      />
      <div className="grid min-w-0 flex-1 grid-cols-1 content-start gap-8">
        <div className="grid grid-cols-1 gap-4">
          <a
            href={`/${chapter}/people/${id}`}
            className="justify-self-start text-body break-words text-ink underline ease-brand hover:no-underline active:text-ink-soft motion-safe:transition-colors motion-safe:duration-fast"
          >
            {name}
          </a>
          <span className="text-body-sm text-ink-soft">{about.filter(Boolean).join(' · ')}</span>
        </div>
        {skills.length > 0 && (
          <div className="flex flex-wrap gap-4">
            {skills.map((skill) => (
              <Tag key={skill}>{skill}</Tag>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/** A row in grey while the people are on their way: a disc, a name and a line under it. */
const waiting = (
  <div aria-hidden className="grid grid-cols-1 gap-32">
    {[0, 1, 2].map((at) => (
      <div key={at} className="flex gap-16">
        <span className="size-48 shrink-0 rounded-control bg-line" />
        <div className="grid content-start gap-4">
          <p className="text-body">
            <Bar>{text.home.title}</Bar>
          </p>
          <p className="text-body-sm">
            <Bar>{words.title}</Bar>
          </p>
        </div>
      </div>
    ))}
  </div>
);

/**
 * The chapter's people, for one of its members: everybody who has said their name, by name, and a
 * search by name or skill. The search runs in the browser, over the list the server answered: a
 * chapter has at most some hundred and fifty people, and every keystroke answers at once.
 */
function People({ me: { chapter, member } }: { me: Me }) {
  const loaded = useAnswer(() => api.people(chapter.slug));
  const [typed, setTyped] = useState('');
  const title = useTitleTakesKeyboard();
  const everybody = loaded.state === 'ready' ? loaded.data : undefined;
  const found = everybody?.filter((person) => isFoundBy(typed, person));
  return (
    <Page>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...title} className="text-title sm:text-title-lg">
            {words.title}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor(chapter.name)}</p>
        </div>
        <Field
          label={words.search}
          type="search"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
        />
      </Card>
      <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-16">
        {/* Said to a screen reader as the list changes under the search. */}
        <p role="status" className="sr-only">
          {found && words.found(found.length)}
        </p>
        {found && found.length > 0 && (
          <ul
            aria-label={words.listOf(chapter.name)}
            className="grid grid-cols-1 divide-y divide-line"
          >
            {found.map((person) => (
              <Row
                key={person.id}
                chapter={chapter.slug}
                person={person}
                isMe={person.id === member.id}
              />
            ))}
          </ul>
        )}
        {found?.length === 0 && <EmptyState>{words.noMatch(typed.trim())}</EmptyState>}
        {loaded.state === 'loading' && waiting}
        {loaded.state === 'refused' && (
          <>
            <p className="text-body-sm text-ink-soft">{words.notLoaded}</p>
            <Button variant="secondary" onClick={loaded.retry}>
              {text.load.retry}
            </Button>
          </>
        )}
      </Card>
      <Button
        variant="quiet"
        onClick={() => {
          location.assign(`/${chapter.slug}/home`);
        }}
      >
        {text.invitations.toHome}
      </Button>
    </Page>
  );
}

/** `/<chapter>/people`: everybody in the chapter, for its members and nobody else. */
export function PeopleScreen({ chapter }: { chapter: string }) {
  return <ChapterScreen chapter={chapter}>{(me) => <People me={me} />}</ChapterScreen>;
}
