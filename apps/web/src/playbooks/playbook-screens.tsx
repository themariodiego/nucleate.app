import { useTabMember } from '../use-tab-member';
import { RecordResourceReady } from '../ui/member-focus';
import { VerifiedPanel, useVerifiedTickets } from '../ui/verified-panel';
import { can, dayOf, searchKey, timeZoneOrDevice, type Playbook } from '@nucleate/shared';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useContext, useEffect, useRef, useState } from 'react';
import { api, requiresAccessCheck, useAnswer, wasAnswered } from '../api';
import {
  readOfflinePlaybooks,
  saveOfflinePlaybooks,
  saveOpenedPlaybook,
} from '../pwa/offline-cache';
import { clearOfflineData, isDeviceOffline, offlineGeneration } from '../pwa/offline-shell';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { KeyboardPlace } from '../ui/keyboard-place';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import { NotLoaded } from '../ui/not-loaded';
import { GuideBody } from './guide-body';
import { GuideEditor } from './guide-editor';
import { GuideHistory } from './guide-history';
import { PlaybookLoading } from './playbook-loading';
import { guideScope, savedCreations } from './guide-drafts';
import { reportMemberRefusal } from '../notifications/recipient-check';
import { GuideSuggestions } from './guide-suggestions';
import { FileLinksCard } from '../links/file-links-card';
import { titleLink } from '../ui/title-link';

const words = text.playbooks;
const titleStyle = 'w-fit max-w-full text-title wrap-anywhere sm:text-title-lg';

function Library({ guides }: { guides: Playbook[] }) {
  const { chapter, member } = useMe();
  const navigate = useNavigate();
  const scope = guideScope(chapter.slug, member.id);
  const [drafts, setDrafts] = useState(() => savedCreations(scope));
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(scope + ':new'))
        setDrafts(savedCreations(scope));
    };
    window.addEventListener('storage', changed);
    return () => {
      window.removeEventListener('storage', changed);
    };
  }, [scope]);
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
      {can(member, 'publish-playbooks') && (
        <KeyboardPlace>
          <div className="grid justify-items-start gap-16">
            <Button
              onClick={() =>
                void navigate({
                  to: '/$chapter/playbooks/new',
                  params: { chapter: chapter.slug },
                  state: { pressed: true },
                  hash: crypto.randomUUID(),
                })
              }
            >
              {words.write}
            </Button>
            {drafts.length > 0 && (
              <ul className="grid gap-8">
                {drafts.map((draft) => (
                  <li key={draft.key}>
                    <Link
                      to="/$chapter/playbooks/new"
                      params={{ chapter: chapter.slug }}
                      hash={draft.slot}
                      state={{ pressed: true }}
                      className={titleLink}
                    >
                      {words.resumeDraft(draft.title.trim())}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </KeyboardPlace>
      )}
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
              {found.map(({ id, title, purpose, category: group, reviewDue }) => (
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
                  <ReviewFlag due={reviewDue} />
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

function ReviewFlag({ due }: { due: string | null }) {
  if (!due || Date.now() < Date.parse(due)) return null;
  return (
    <p className="w-fit rounded-field border border-line-strong px-8 py-4 text-body-sm">
      {words.reviewDue}
    </p>
  );
}

function Reader({ guide, visit }: { guide: Playbook; visit: () => () => boolean }) {
  const { member, chapter } = useMe();
  const navigate = useNavigate();
  const read = useAnswer(async () => {
    if (isDeviceOffline()) return;
    const current = visit();
    try {
      await api.readPlaybook(chapter.slug, guide.id, member.id);
    } catch (error) {
      if (!current()) return;
      reportMemberRefusal(chapter.slug, member.id, error, current);
      throw error;
    }
  });
  useEffect(() => {
    saveOpenedPlaybook(chapter.slug, member.id, guide);
  }, [chapter.slug, member.id, guide]);
  const titleFocus = useTitleTakesKeyboard();
  const params = { chapter: chapter.slug, id: guide.id };
  // A bookmarked heading can arrive before the library request has finished.
  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    if (/^section-\d+$/.test(fragment)) document.getElementById(fragment)?.focus();
  }, [guide.id]);
  return (
    <>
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
        <ReviewFlag due={guide.reviewDue} />
        {can(member, 'publish-playbooks') && (
          <div className="flex flex-wrap gap-8">
            <Button
              onClick={() =>
                void navigate({
                  to: '/$chapter/playbooks/$id/edit',
                  params,
                  state: { pressed: true },
                })
              }
            >
              {words.edit}
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                void navigate({
                  to: '/$chapter/playbooks/$id/history',
                  params,
                  state: { pressed: true },
                })
              }
            >
              {words.history}
            </Button>
          </div>
        )}
        <GuideBody body={guide.body} jump />
        <GuideSuggestions guide={guide} />
      </Card>
      <FileLinksCard targetKind="playbook" targetId={guide.id} />
    </>
  );
}

export function PlaybookScreen({ id, mode }: { id?: string; mode?: 'new' | 'edit' | 'history' }) {
  const { chapter, member } = useMe();
  const scope = chapter.slug + ':' + member.id;
  const heading = useTitleTakesKeyboard();
  const slot = useLocation({ select: (location) => location.hash });
  if (mode && !can(member, 'publish-playbooks'))
    return (
      <Card>
        <h1 {...heading} className={titleStyle}>
          {words.restricted}
        </h1>
      </Card>
    );
  if (mode === 'new') return <GuideEditor key={scope + ':' + slot} slot={slot} />;
  return <PublishedScreen key={scope} id={id} mode={mode} />;
}

const readGuides = async (chapter: string, memberId: string) => {
  const gen = offlineGeneration();
  try {
    const data = await api.playbooks(chapter, memberId);
    if (offlineGeneration() === gen) saveOfflinePlaybooks(chapter, memberId, data);
    return { memberId, data };
  } catch (error) {
    if (requiresAccessCheck(error)) {
      if (offlineGeneration() === gen) clearOfflineData();
      throw error;
    }
    if (isDeviceOffline() && !wasAnswered(error)) {
      const cached = readOfflinePlaybooks(chapter, memberId);
      if (cached) return { memberId, data: cached };
    }
    throw error;
  }
};

function PublishedScreen({
  id,
  mode,
}: {
  id: string | undefined;
  mode: 'edit' | 'history' | undefined;
}) {
  const { chapter, member } = useMe();
  const { state, guard } = useTabMember(chapter.slug, member.id, readGuides, undefined, true);
  const refused = state.kind === 'refused' || state.kind === 'changed';
  const heading = useTitleTakesKeyboard(refused);
  const ticket = useVerifiedTickets();
  const onAttach = useContext(RecordResourceReady);
  const notice = (
    <Card className="grid grid-cols-1 justify-items-start gap-16">
      <h1 {...heading} className={titleStyle}>
        {refused ? text.places.playbooks.name : words.missing}
      </h1>
      {refused ? (
        <NotLoaded says={words.failed} retry={guard.check} />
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
  return (
    <VerifiedPanel
      data={state.kind === 'ready' ? state.data : undefined}
      ticket={ticket}
      onAttach={onAttach}
      fallback={refused ? notice : <PlaybookLoading mode={mode} />}
    >
      {(guides) => {
        if (!id) return <Library guides={guides} />;
        const guide = guides.find((entry) => entry.id === id);
        if (!guide) return notice;
        if (mode === 'edit') return <GuideEditor guide={guide} />;
        if (mode === 'history') return <GuideHistory guide={guide} />;
        return <Reader guide={guide} visit={guard.currentVisit} />;
      }}
    </VerifiedPanel>
  );
}
