import { can } from '@nucleate/shared';
import type { ImportContext } from '@nucleate/shared/imports';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { refusalOf } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { importWords as words, text } from '../text';
import { Card } from '../ui/card';
import { useLeaveGuard } from '../ui/leave-guard';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { Segmented, tabId } from '../ui/segmented';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { EventsImportCard } from './events-import-card';
import { importsApi } from './imports-api';
import { MembersImportCard } from './members-import-card';

const titleType = 'w-fit text-title sm:text-title-lg';

type ImportTab = 'members' | 'events';
const importTabs = [
  { id: 'members', name: words.tabs.members },
  { id: 'events', name: words.tabs.events },
] as const;

/** The way back to Settings: a 44-pixel target above the heading, matching Back to Home / Rank. */
function BackToSettings({ chapterSlug }: { chapterSlug: string }) {
  return (
    <Link
      to="/$chapter/settings"
      params={{ chapter: chapterSlug }}
      state={{ pressed: true }}
      className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
    >
      {words.backToSettings}
    </Link>
  );
}

/** Content-shaped skeleton matching the loaded header card + active import card height. */
function ImportWaiting({ chapterSlug }: { chapterSlug: string }) {
  return (
    <div aria-busy="true" className="grid grid-cols-1 gap-24">
      <Card className="grid grid-cols-1 gap-8">
        <BackToSettings chapterSlug={chapterSlug} />
        <div aria-hidden className="grid grid-cols-1 gap-24">
          <div className="grid grid-cols-1 gap-8">
            {waitingLine(words.title, titleType)}
            {waitingLine(words.whatFor, 'max-w-form text-body-sm')}
          </div>
          <div className="grid grid-cols-2 gap-8 sm:flex sm:flex-wrap">
            {importTabs.map((choice) => (
              <div
                key={choice.id}
                className="inline-flex min-h-control-dense items-center justify-center rounded-control bg-line px-16 text-body-sm"
              >
                <span className="invisible">{choice.name}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>
      <Card aria-hidden className="grid grid-cols-1 gap-16">
        <div className="grid grid-cols-1 gap-8">
          {waitingLine(words.members.heading, 'text-title-sm')}
          {waitingLine(words.members.whatFor, 'max-w-form text-body-sm')}
        </div>
        <div className="grid max-w-form grid-cols-1 gap-8">
          {waitingLine(words.members.fileLabel)}
          {waitingBlock('h-control rounded-field')}
          {waitingLine(words.members.fileHint)}
        </div>
      </Card>
      <span className="sr-only">{text.load.waiting}</span>
    </div>
  );
}

function ImportContent({
  chapterSlug,
  data,
  onAccessDenied,
  onMembersDirty,
  onEventsDirty,
}: {
  chapterSlug: string;
  data: ImportContext;
  onAccessDenied: (error: unknown) => void;
  onMembersDirty: (dirty: boolean) => void;
  onEventsDirty: (dirty: boolean) => void;
}) {
  const { ref: titleRef, tabIndex: titleTabIndex } = useTitleTakesKeyboard();
  const tabsId = useId();
  const [tab, setTab] = useState<ImportTab>('members');

  return (
    <div className="grid grid-cols-1 gap-24">
      <Card className="grid grid-cols-1 gap-8">
        <BackToSettings chapterSlug={chapterSlug} />
        <div className="grid grid-cols-1 gap-24">
          <div className="grid grid-cols-1 gap-8">
            <h1 ref={titleRef} tabIndex={titleTabIndex} className={titleType}>
              {words.title}
            </h1>
            <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.whatFor}</p>
          </div>
          <Segmented
            label={words.tabsLabel}
            id={tabsId}
            choices={importTabs}
            chosen={tab}
            onChoose={setTab}
          />
        </div>
      </Card>

      <div role="tabpanel" aria-labelledby={tabId(tabsId, 'members')} hidden={tab !== 'members'}>
        <MembersImportCard
          chapterSlug={chapterSlug}
          memberId={data.memberId}
          onAccessDenied={onAccessDenied}
          onDirtyChange={onMembersDirty}
        />
      </div>

      <div role="tabpanel" aria-labelledby={tabId(tabsId, 'events')} hidden={tab !== 'events'}>
        <EventsImportCard
          chapterSlug={chapterSlug}
          memberId={data.memberId}
          today={data.today}
          timeZone={data.timeZone}
          onAccessDenied={onAccessDenied}
          onDirtyChange={onEventsDirty}
        />
      </div>
    </div>
  );
}

const readImportContext = (chapter: string, expectedMember: string) =>
  importsApi.read(chapter, expectedMember);

function LeadImport({ chapterSlug, memberId }: { chapterSlug: string; memberId: string }) {
  const { state, guard } = useTabMember(chapterSlug, memberId, readImportContext);
  const [membersDirty, setMembersDirty] = useState(false);
  const [eventsDirty, setEventsDirty] = useState(false);

  const leaveGuard = useLeaveGuard(() => Boolean(guard.ticket()) && (membersDirty || eventsDirty));

  const refusal = state.kind === 'refused' ? refusalOf(state.error) : undefined;
  const fallback =
    state.kind === 'checking' ? (
      <ImportWaiting chapterSlug={chapterSlug} />
    ) : state.kind === 'changed' ? (
      <Card className="grid grid-cols-1 gap-8">
        <BackToSettings chapterSlug={chapterSlug} />
        <div className="grid grid-cols-1 gap-16">
          <h1 className={titleType}>{words.title}</h1>
          <MemberChanged />
        </div>
      </Card>
    ) : state.kind === 'refused' ? (
      refusal === 'signed-out' || refusal === 'not-found' ? (
        <Card className="grid grid-cols-1 gap-8">
          <BackToSettings chapterSlug={chapterSlug} />
          <div className="grid grid-cols-1 gap-16">
            <h1 className={titleType}>{words.title}</h1>
            <MemberChanged error={state.error} />
          </div>
        </Card>
      ) : refusal === 'not-allowed' ? (
        <NotForYourRole action="import-data" saidByTheServer takesKeyboard />
      ) : (
        <Card className="grid grid-cols-1 gap-8">
          <BackToSettings chapterSlug={chapterSlug} />
          <div className="grid grid-cols-1 gap-16">
            <h1 className={titleType}>{words.title}</h1>
            <NotLoaded says={words.notLoaded} retry={guard.check} announce />
          </div>
        </Card>
      )
    ) : null;

  return (
    <>
      <VerifiedPanel
        key={memberId}
        data={state.kind === 'ready' ? state.data : undefined}
        ticket={guard.ticket}
        recovery={state.kind === 'changed' || state.kind === 'refused'}
        fallback={fallback}
      >
        {(data) => (
          <ImportContent
            chapterSlug={chapterSlug}
            data={data}
            onAccessDenied={guard.deny}
            onMembersDirty={setMembersDirty}
            onEventsDirty={setEventsDirty}
          />
        )}
      </VerifiedPanel>
      {leaveGuard}
    </>
  );
}

/** `/<chapter>/settings/import`: lead-only CSV/TSV import for members and past events (story 11.5; N4). */
export function ImportScreen() {
  const me = useMe();
  if (!can(me.member, 'import-data')) return <NotForYourRole action="import-data" />;
  return (
    <LeadImport
      key={me.chapter.slug + '/' + me.member.id}
      chapterSlug={me.chapter.slug}
      memberId={me.member.id}
    />
  );
}
