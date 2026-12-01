import { dayOf, searchKey, sectionsOf, timeZoneOrDevice, type Playbook } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { api, useAnswer } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { inSentence, titleLink } from '../ui/title-link';

const words = text.playbooks;
const titleStyle = 'text-title wrap-anywhere sm:text-title-lg';

function Library({ guides }: { guides: Playbook[] }) {
  const { chapter } = useMe();
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const categories = [...new Set(guides.map((guide) => guide.category))].sort();
  const wanted = searchKey(query).split(' ');
  const options: Record<string, string> = { '': words.all };
  for (const name of categories) options[name] = name;
  const found = guides.filter((guide) => {
    const content = searchKey([guide.title, guide.purpose, guide.body].join(' '));
    return (
      (!category || category === guide.category) && wanted.every((word) => content.includes(word))
    );
  });

  return (
    <Card className="grid grid-cols-1 gap-24">
      <h1 {...useTitleTakesKeyboard()} className={titleStyle}>
        {text.places.playbooks.name}
      </h1>
      {guides.length === 0 ? (
        <EmptyState>{words.empty}</EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-16 sm:grid-cols-2">
            <Field
              ref={search}
              type="search"
              label={words.search}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
            />
            <Choice
              label={words.category}
              name="category"
              options={options}
              value={category}
              onChange={setCategory}
            />
          </div>
          <p role="status" className="sr-only">
            {found.length ? words.matches(found.length) : words.noMatch}
          </p>
          {found.length ? (
            <ul className="grid grid-cols-1 divide-y divide-line">
              {found.map(({ id, title, purpose, category: group }) => (
                <li
                  key={id}
                  className="grid grid-cols-1 justify-items-start gap-4 py-16 first:pt-0 last:pb-0"
                >
                  <p className="text-caption wrap-anywhere text-ink-soft">{group}</p>
                  <Link
                    to="/$chapter/playbooks/$id"
                    params={{ chapter: chapter.slug, id }}
                    state={{ pressed: true }}
                    className={titleLink}
                  >
                    {title}
                  </Link>
                  <p className="text-body-sm wrap-anywhere text-ink-soft">{purpose}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setCategory('');
                    search.current?.focus();
                  }}
                >
                  {words.clear}
                </Button>
              }
            >
              {words.noMatch}
            </EmptyState>
          )}
        </>
      )}
    </Card>
  );
}

function Reader({ guide }: { guide: Playbook }) {
  const { chapter, member } = useMe();
  const read = useAnswer(() => api.readPlaybook(chapter.slug, guide.id));
  const titleFocus = useTitleTakesKeyboard();
  const sections = sectionsOf(guide.body);
  // A bookmarked heading can arrive before the library request has finished.
  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    if (/^section-\d+$/.test(fragment)) document.getElementById(fragment)?.focus();
  }, [guide.id]);
  return (
    <Card className="grid grid-cols-1 gap-24">
      <header className="grid grid-cols-1 gap-8">
        <p className="text-caption wrap-anywhere text-ink-soft">{guide.category}</p>
        <h1 {...titleFocus} className={titleStyle}>
          {guide.title}
        </h1>
        <p className="leading-reading wrap-anywhere">{guide.purpose}</p>
        <div className="grid grid-cols-1 gap-4 text-body-sm wrap-anywhere text-ink-soft">
          <p>{words.owner(guide.owner ?? words.leads)}</p>
          <p>
            {words.reviewed}{' '}
            {guide.reviewedAt ? (
              <time dateTime={guide.reviewedAt}>
                {dayOf(new Date(guide.reviewedAt), timeZoneOrDevice(member.timeZone))}
              </time>
            ) : (
              words.noReview
            )}
          </p>
        </div>
      </header>
      {read.state === 'refused' && (
        <NotLoaded says={text.onboarding.readFailed} retry={read.retry} />
      )}
      {sections.length > 0 && (
        <nav
          aria-label={words.contents}
          className="grid grid-cols-1 justify-items-start rounded-field bg-canvas p-16"
        >
          <h2 className="text-title-sm">{words.contents}</h2>
          {sections.map(({ heading }, i) => (
            <a
              key={i}
              href={`#section-${i + 1}`}
              className={
                inSentence +
                ' inline-flex min-h-control-dense min-w-control-dense items-center wrap-anywhere'
              }
            >
              {heading ?? words.overview}
            </a>
          ))}
        </nav>
      )}
      {sections.map(({ heading, body }, i) => (
        <section key={i} className="grid grid-cols-1 gap-12">
          <h2
            id={`section-${i + 1}`}
            tabIndex={-1}
            className="w-fit max-w-full text-title-sm wrap-anywhere"
          >
            {heading ?? words.overview}
          </h2>
          {body
            .split(/\n\s*\n/)
            .filter(Boolean)
            .map((paragraph, index) => (
              <p key={index} className="leading-reading whitespace-pre-line wrap-anywhere">
                {paragraph}
              </p>
            ))}
        </section>
      ))}
    </Card>
  );
}

export function PlaybookScreen({ id }: { id?: string }) {
  const { chapter } = useMe();
  const answer = useAnswer(() => api.playbooks(chapter.slug));
  const heading = useTitleTakesKeyboard(answer.state === 'refused');
  if (answer.state === 'loading')
    return (
      <Card aria-busy className="grid grid-cols-1 gap-24">
        <div aria-hidden className="grid grid-cols-1 gap-16">
          {waitingLine(text.places.playbooks.name, titleStyle)}
          {waitingBlock('h-control rounded-field')}
          {waitingLine(words.empty)}
        </div>
        <p className="sr-only">{text.load.waiting}</p>
      </Card>
    );
  if (answer.state === 'ready') {
    if (!id) return <Library guides={answer.data} />;
    const guide = answer.data.find((entry) => entry.id === id);
    if (guide) return <Reader guide={guide} />;
  }
  return (
    <Card className="grid grid-cols-1 justify-items-start gap-16">
      <h1 {...heading} className={titleStyle}>
        {answer.state === 'refused' ? text.places.playbooks.name : words.missing}
      </h1>
      {answer.state === 'refused' ? (
        <NotLoaded says={words.failed} retry={answer.retry} />
      ) : (
        <Link
          to="/$chapter/$place"
          params={{ chapter: chapter.slug, place: 'playbooks' }}
          className={titleLink}
        >
          {words.browse}
        </Link>
      )}
    </Card>
  );
}
