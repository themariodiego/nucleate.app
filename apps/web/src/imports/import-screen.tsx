import { can } from '@nucleate/shared';
import type { ImportContext } from '@nucleate/shared/imports';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { refusalOf } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { importWords as words, text } from '../text';
import { Card } from '../ui/card';
import { useLeaveGuard } from '../ui/leave-guard';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { titleLink } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { EventsImportCard } from './events-import-card';
import { importsApi } from './imports-api';
import { MembersImportCard } from './members-import-card';

const titleType = 'w-fit text-title sm:text-title-lg';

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

  return (
    <div className="grid grid-cols-1 gap-24">
      <Card className="grid grid-cols-1 justify-items-start gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h1 ref={titleRef} tabIndex={titleTabIndex} className={titleType}>
            {words.title}
          </h1>
          <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <Link
          to="/$chapter/settings"
          params={{ chapter: chapterSlug }}
          state={{ pressed: 'ifUnclaimed' }}
          className={titleLink}
        >
          {words.backToSettings}
        </Link>
      </Card>

      <MembersImportCard
        chapterSlug={chapterSlug}
        memberId={data.memberId}
        onAccessDenied={onAccessDenied}
        onDirtyChange={onMembersDirty}
      />

      <EventsImportCard
        chapterSlug={chapterSlug}
        memberId={data.memberId}
        today={data.today}
        onAccessDenied={onAccessDenied}
        onDirtyChange={onEventsDirty}
      />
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
      <Card aria-busy="true" className="grid grid-cols-1 gap-16">
        <h1 className={titleType}>{words.title}</h1>
        <p role="status">{text.load.waiting}</p>
      </Card>
    ) : state.kind === 'changed' ? (
      <Card className="grid grid-cols-1 gap-16">
        <h1 className={titleType}>{words.title}</h1>
        <MemberChanged />
      </Card>
    ) : state.kind === 'refused' ? (
      refusal === 'signed-out' || refusal === 'not-found' ? (
        <Card className="grid grid-cols-1 gap-16">
          <h1 className={titleType}>{words.title}</h1>
          <MemberChanged error={state.error} />
        </Card>
      ) : refusal === 'not-allowed' ? (
        <NotForYourRole action="import-data" saidByTheServer takesKeyboard />
      ) : (
        <Card className="grid grid-cols-1 gap-16">
          <h1 className={titleType}>{words.title}</h1>
          <NotLoaded says={words.notLoaded} retry={guard.check} announce />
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
