import { dayWithYear, timeZoneOrDevice } from '@nucleate/shared';
import { visibleRecordSections } from '@nucleate/shared/record';
import { Link } from '@tanstack/react-router';
import { useCallback, type ReactNode } from 'react';
import { refusalOf } from '../api';
import { Notice } from '../home-screen';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { growthWords as words, text } from '../text';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { recordApi } from './record-api';

const titleType = 'text-title sm:text-title-lg';

const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-16">
      {waitingLine(words.title, titleType)}
      {waitingLine(words.memberRecordSubtitle, 'text-body-sm')}
      {waitingLine(words.sections.task, 'text-title-sm')}
      {waitingLine(words.subtitle, 'text-body')}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

function BackToGrowth() {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/$place"
      params={{ chapter: chapter.slug, place: 'growth' }}
      state={{ pressed: true }}
      className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
    >
      {words.backToGrowth}
    </Link>
  );
}

/**
 * `/<chapter>/growth/shared/<id>`: read-only view of a member's contribution record for a lead
 * whom they explicitly shared it with. Returns a calm refusal notice for anyone else (404).
 */
export function SharedRecordScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const read = useCallback(
    async (slug: string, expected: string) => {
      const data = await recordApi.readShared(slug, expected, id);
      return { memberId: data.memberId, data };
    },
    [id],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read);
  const refused = state.kind === 'refused' ? refusalOf(state.error) : undefined;

  if (state.kind === 'changed' || refused === 'signed-out') {
    return (
      <Card>
        <MemberChanged error={state.kind === 'refused' ? state.error : undefined} heading />
      </Card>
    );
  }

  if (refused === 'not-found') {
    return (
      <Card className="grid grid-cols-1 gap-8">
        <BackToGrowth />
        <Notice title={words.cannotSeeTitle} takesKeyboard>
          <p className="text-body-sm text-ink-soft">{words.cannotSeeSays}</p>
        </Notice>
      </Card>
    );
  }

  if (state.kind === 'refused') {
    return (
      <Card className="grid grid-cols-1 gap-8">
        <BackToGrowth />
        <h1 {...heading} className={titleType}>
          {words.sharedRecordTitle}
        </h1>
        <NotLoaded says={words.sharedFailed} retry={guard.check} />
      </Card>
    );
  }

  return (
    <Card aria-busy={state.kind === 'checking' || undefined} className="grid grid-cols-1 gap-8">
      <BackToGrowth />
      <VerifiedPanel
        key={member.id + ':' + id}
        ticket={guard.ticket}
        data={state.kind === 'ready' ? state.data : undefined}
        fallback={waiting}
      >
        {(data) => {
          const zone = timeZoneOrDevice(data.timeZone);
          const sections = visibleRecordSections(data.entries);
          return (
            <div className="grid grid-cols-1 gap-24">
              <div className="grid grid-cols-1 gap-8">
                <h1 {...heading} className={titleType}>
                  {words.memberRecordTitle(data.owner.name)}
                </h1>
                <p className="text-body-sm text-ink-soft">{words.memberRecordSubtitle}</p>
              </div>
              {sections.length === 0 ? (
                <EmptyState>{words.sharedEmpty}</EmptyState>
              ) : (
                <div className="grid grid-cols-1 gap-24">
                  {sections.map(({ kind, items }) => (
                    <section key={kind} className="grid grid-cols-1 gap-8">
                      <h2 className="text-title-sm">{words.sections[kind]}</h2>
                      <ul
                        aria-label={words.sections[kind]}
                        className="grid grid-cols-1 divide-y divide-line"
                      >
                        {items.map((entry) => (
                          <li
                            key={entry.key}
                            className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0"
                          >
                            <p className="text-body leading-reading wrap-anywhere">{entry.text}</p>
                            <p className="text-body-sm text-ink-soft">
                              {dayWithYear(new Date(entry.at), zone)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>
          );
        }}
      </VerifiedPanel>
    </Card>
  );
}
