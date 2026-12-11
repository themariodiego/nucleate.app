import { can } from '@nucleate/shared';
import { useState } from 'react';
import { memberChanged, refusalOf, responseStatus } from '../api';
import { useMe } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { healthWords as words } from '../text/health';
import { Card } from '../ui/card';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useTabMember } from '../use-tab-member';
import { healthApi } from './health-api';
import { healthTitleType, HealthView, healthWaiting } from './health-cards';

function Health({ chapterSlug, memberId }: { chapterSlug: string; memberId: string }) {
  const showToast = useToast();
  const { state, guard } = useTabMember(chapterSlug, memberId, healthApi.read);
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    const ticket = guard.ticket();
    if (!ticket) return;
    setExporting(true);
    try {
      const { blob, filename } = await healthApi.exportCsv(chapterSlug, memberId);
      if (!ticket.current()) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
      showToast({ message: words.exported });
    } catch (error) {
      if (!ticket.current()) return;
      if (memberChanged(error) || responseStatus(error) === 401 || responseStatus(error) === 403) {
        guard.deny(error);
        return;
      }
      showToast({ message: words.exportFailed });
    } finally {
      setExporting(false);
    }
  };

  const refusal = state.kind === 'refused' ? refusalOf(state.error) : undefined;
  const fallback =
    state.kind === 'checking' ? (
      healthWaiting
    ) : state.kind === 'changed' ? (
      <Card className="grid grid-cols-1 gap-16">
        <h1 className={healthTitleType}>{words.title}</h1>
        <MemberChanged />
      </Card>
    ) : state.kind === 'refused' ? (
      refusal === 'signed-out' ? (
        <Card className="grid grid-cols-1 gap-16">
          <h1 className={healthTitleType}>{words.title}</h1>
          <MemberChanged error={state.error} />
        </Card>
      ) : refusal === 'not-allowed' ? (
        <NotForYourRole action="see-chapter-health" saidByTheServer takesKeyboard />
      ) : (
        <Card className="grid grid-cols-1 gap-16">
          <h1 className={healthTitleType}>{words.title}</h1>
          <NotLoaded says={words.notLoaded} retry={guard.check} announce />
        </Card>
      )
    ) : null;

  return (
    <VerifiedPanel
      key={memberId}
      data={state.kind === 'ready' ? state.data : undefined}
      ticket={guard.ticket}
      recovery={state.kind === 'changed' || state.kind === 'refused'}
      fallback={fallback}
    >
      {(data) => (
        <HealthView data={data} exporting={exporting} onExport={() => void handleExport()} />
      )}
    </VerifiedPanel>
  );
}

/** `/<chapter>/health`: chapter health numbers for leads alone (story 10.3; R23). */
export function HealthScreen() {
  const me = useMe();
  if (!can(me.member, 'see-chapter-health')) return <NotForYourRole action="see-chapter-health" />;
  return (
    <Health
      key={me.chapter.slug + '/' + me.member.id}
      chapterSlug={me.chapter.slug}
      memberId={me.member.id}
    />
  );
}
