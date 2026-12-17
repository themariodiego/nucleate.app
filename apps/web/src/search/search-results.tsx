import {
  dayOf,
  dayOfDate,
  timeOfDay,
  timeZoneOrDevice,
  type SearchEvent,
  type SearchPerson,
  type SearchPlaybook,
  type SearchResults,
  type SearchTask,
} from '@nucleate/shared';
import { searchLimits } from '@nucleate/shared/search';
import { Link } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { photoAt } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { searchWords as words } from '../text/search';
import { Avatar } from '../ui/avatar';
import { Card } from '../ui/card';
import { Tag } from '../ui/tag';
import { titleLink } from '../ui/title-link';

const and = new Intl.ListFormat('en', { type: 'conjunction' });

function GroupCard({
  title,
  count,
  hasMore,
  children,
}: {
  title: string;
  count: number;
  hasMore: boolean;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <Card>
      <section aria-labelledby={headingId} className="grid grid-cols-1 gap-16">
        <div className="flex items-baseline gap-8">
          <h2 id={headingId} className="text-title-sm">
            {title}
          </h2>
          <span className="text-body-sm text-ink-soft">{count}</span>
        </div>
        <ul aria-label={title} className="grid grid-cols-1 divide-y divide-line">
          {children}
        </ul>
        {hasMore && (
          <p className="text-caption text-ink-soft">{words.more(searchLimits.perGroup)}</p>
        )}
      </section>
    </Card>
  );
}

function TaskRow({
  chapter,
  task,
  chapterZone,
}: {
  chapter: string;
  task: SearchTask;
  chapterZone: string;
}) {
  const details = [
    words.taskSizes[task.size],
    task.due ? words.due(dayOfDate(task.due, chapterZone)) : null,
    task.holder
      ? task.state === 'done'
        ? words.finishedBy(task.holder)
        : words.heldBy(task.holder)
      : null,
  ].filter(Boolean);

  return (
    <li className="grid grid-cols-1 gap-8 py-12 first:pt-0 last:pb-0">
      <Link
        to="/$chapter/task/$id"
        params={{ chapter, id: task.id }}
        state={{ pressed: true }}
        className={titleLink}
      >
        {task.title}
      </Link>
      <div className="flex flex-wrap items-center gap-8">
        <Tag>{words.taskStates[task.state]}</Tag>
        {task.team && <Tag>{task.team}</Tag>}
        {details.length > 0 && (
          <span className="text-body-sm wrap-anywhere text-ink-soft">{details.join(' · ')}</span>
        )}
      </div>
    </li>
  );
}

function PlaybookRow({ chapter, guide }: { chapter: string; guide: SearchPlaybook }) {
  return (
    <li className="grid grid-cols-1 gap-4 py-12 first:pt-0 last:pb-0">
      <Link
        to="/$chapter/playbooks/$id"
        params={{ chapter, id: guide.id }}
        state={{ pressed: true }}
        className={titleLink}
      >
        {guide.title}
      </Link>
      <div className="flex flex-wrap items-center gap-8">
        <Tag>{guide.category}</Tag>
      </div>
      {guide.purpose && <p className="text-body-sm wrap-anywhere text-ink-soft">{guide.purpose}</p>}
    </li>
  );
}

function EventRow({
  chapter,
  event,
  readerZone,
}: {
  chapter: string;
  event: SearchEvent;
  readerZone: string;
}) {
  const isPast =
    event.kind === 'event' && event.endsAt !== null && Date.parse(event.endsAt) <= Date.now();
  const when =
    event.startsAt !== null
      ? text.when(
          dayOf(new Date(event.startsAt), readerZone),
          timeOfDay(new Date(event.startsAt), readerZone),
        )
      : event.roughDate
        ? dayOfDate(event.roughDate, readerZone)
        : null;
  const tag =
    event.kind === 'draft'
      ? words.eventKinds.draft
      : event.kind === 'proposal'
        ? words.eventKinds.proposal
        : event.kind === 'review'
          ? words.eventKinds.review
          : isPast
            ? words.eventKinds.past
            : null;
  const details = [when, event.location || null].filter(Boolean);

  const link =
    event.kind === 'event' ? (
      <Link
        to="/$chapter/events/$id"
        params={{ chapter, id: event.id }}
        state={{ pressed: true }}
        className={titleLink}
      >
        {event.title}
      </Link>
    ) : event.kind === 'draft' ? (
      <Link
        to="/$chapter/events/drafts/{-$id}"
        params={{ chapter, id: event.id }}
        state={{ pressed: true }}
        className={titleLink}
      >
        {event.title}
      </Link>
    ) : event.kind === 'proposal' ? (
      <Link
        to="/$chapter/events/proposals/$id"
        params={{ chapter, id: event.id }}
        state={{ pressed: true }}
        className={titleLink}
      >
        {event.title}
      </Link>
    ) : (
      <Link
        to="/$chapter/events/review/{-$id}"
        params={{ chapter, id: event.id }}
        state={{ pressed: true }}
        className={titleLink}
      >
        {event.title}
      </Link>
    );

  return (
    <li className="grid grid-cols-1 gap-8 py-12 first:pt-0 last:pb-0">
      {link}
      {(tag !== null || details.length > 0) && (
        <div className="flex flex-wrap items-center gap-8">
          {tag && <Tag>{tag}</Tag>}
          {details.length > 0 && (
            <span className="text-body-sm wrap-anywhere text-ink-soft">{details.join(' · ')}</span>
          )}
        </div>
      )}
    </li>
  );
}

function PersonRow({ chapter, person }: { chapter: string; person: SearchPerson }) {
  const about = [
    text.roleName[person.role],
    person.status === 'paused' ? words.paused : null,
    person.teams.length > 0 ? words.onTeams(and.format(person.teams)) : null,
  ].filter(Boolean);

  return (
    <li className="flex items-start gap-12 py-12 first:pt-0 last:pb-0">
      <Avatar size="small" name={person.name} src={photoAt(chapter, person.photo)} alt="" />
      <div className="-mt-8 grid min-w-0 flex-1 grid-cols-1 gap-4">
        <Link
          to="/$chapter/people/$id"
          params={{ chapter, id: person.id }}
          state={{ pressed: true }}
          className={titleLink}
        >
          {person.name}
        </Link>
        <p className="text-body-sm wrap-anywhere text-ink-soft">{about.join(' · ')}</p>
        {person.line && <p className="text-body-sm wrap-anywhere text-ink-soft">{person.line}</p>}
        {person.skills.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-4">
            {person.skills.map((skill) => (
              <Tag key={skill}>{skill}</Tag>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/** Renders search matches grouped cleanly by kind (Tasks, Playbooks, Events, People). */
export function SearchResultGroups({ results }: { results: SearchResults }) {
  const { chapter, member } = useMe();
  const readerZone = timeZoneOrDevice(member.timeZone);

  return (
    <>
      {results.tasks.length > 0 && (
        <GroupCard
          title={words.groups.tasks}
          count={results.tasks.length}
          hasMore={results.more.tasks}
        >
          {results.tasks.map((task) => (
            <TaskRow
              key={task.id}
              chapter={chapter.slug}
              task={task}
              chapterZone={results.timeZone}
            />
          ))}
        </GroupCard>
      )}

      {results.playbooks.length > 0 && (
        <GroupCard
          title={words.groups.playbooks}
          count={results.playbooks.length}
          hasMore={results.more.playbooks}
        >
          {results.playbooks.map((guide) => (
            <PlaybookRow key={guide.id} chapter={chapter.slug} guide={guide} />
          ))}
        </GroupCard>
      )}

      {results.events.length > 0 && (
        <GroupCard
          title={words.groups.events}
          count={results.events.length}
          hasMore={results.more.events}
        >
          {results.events.map((event) => (
            <EventRow
              key={`${event.kind}:${event.id}`}
              chapter={chapter.slug}
              event={event}
              readerZone={readerZone}
            />
          ))}
        </GroupCard>
      )}

      {results.people.length > 0 && (
        <GroupCard
          title={words.groups.people}
          count={results.people.length}
          hasMore={results.more.people}
        >
          {results.people.map((person) => (
            <PersonRow key={person.id} chapter={chapter.slug} person={person} />
          ))}
        </GroupCard>
      )}
    </>
  );
}
