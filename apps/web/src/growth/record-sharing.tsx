import { dayWithYear, timeZoneOrDevice } from '@nucleate/shared';
import type { RecordLead, SharedRecordLink } from '@nucleate/shared/record';
import { Link } from '@tanstack/react-router';
import { photoAt } from '../api';
import { growthWords as words } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { inSentence } from '../ui/title-link';

/** One active chapter lead row inside the Sharing card. Stacks cleanly below `sm` so names never squeeze. */
function LeadShareRow({
  chapter,
  lead,
  pending,
  onToggle,
}: {
  chapter: string;
  lead: RecordLead;
  pending: boolean;
  onToggle: (leadId: string, shared: boolean) => void;
}) {
  return (
    <li className="flex flex-col items-start gap-12 py-16 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-16">
      <div className="flex w-full min-w-0 items-center gap-12 sm:w-auto sm:flex-1">
        <Avatar size="small" name={lead.name} src={photoAt(chapter, lead.photo)} alt="" />
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <p className="text-body wrap-anywhere">{lead.name}</p>
          <p className="text-body-sm text-ink-soft">
            {lead.shared ? words.canSee : words.cannotSee}
          </p>
        </div>
      </div>
      <KeyboardPlace>
        <Button
          variant="secondary"
          dense
          loading={pending}
          aria-label={
            lead.shared ? words.stopSharingNamed(lead.name) : words.shareWithNamed(lead.name)
          }
          {...oncePerGesture(() => {
            onToggle(lead.id, !lead.shared);
          })}
        >
          {lead.shared ? words.stopSharing : words.share}
        </Button>
      </KeyboardPlace>
    </li>
  );
}

/** Per-lead sharing controls for the signed-in member's own record. */
export function SharingCard({
  chapter,
  chapterName,
  leads,
  pendingKeys,
  onToggle,
}: {
  chapter: string;
  chapterName: string;
  leads: RecordLead[];
  pendingKeys: ReadonlySet<string>;
  onToggle: (leadId: string, shared: boolean) => void;
}) {
  return (
    <Card className="grid grid-cols-1 gap-16">
      <div className="grid grid-cols-1 gap-8">
        <h2 className="text-title-sm">{words.sharingTitle}</h2>
        <p className="text-body-sm text-ink-soft">{words.sharingPrivacy}</p>
      </div>
      {leads.length === 0 ? (
        <p className="text-body-sm text-ink-soft">{words.noOtherLeads(chapterName)}</p>
      ) : (
        <ul aria-label={words.chapterLeads} className="grid grid-cols-1 divide-y divide-line">
          {leads.map((lead) => (
            <LeadShareRow
              key={lead.id}
              chapter={chapter}
              lead={lead}
              pending={pendingKeys.has(`share:${lead.id}`)}
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Records that other chapter members have shared with this lead. */
export function SharedWithMeCard({
  chapter,
  timeZone,
  members,
}: {
  chapter: string;
  timeZone: string;
  members: SharedRecordLink[];
}) {
  const zone = timeZoneOrDevice(timeZone);
  return (
    <Card className="grid grid-cols-1 gap-16">
      <div className="grid grid-cols-1 gap-8">
        <h2 className="text-title-sm">{words.sharedWithYouTitle}</h2>
        <p className="text-body-sm text-ink-soft">{words.sharedWithYouSubtitle}</p>
      </div>
      <ul aria-label={words.sharedRecordsList} className="grid grid-cols-1 divide-y divide-line">
        {members.map((person) => (
          <li
            key={person.id}
            className="flex flex-wrap items-center gap-x-12 gap-y-4 py-16 first:pt-0 last:pb-0"
          >
            <Avatar size="small" name={person.name} src={photoAt(chapter, person.photo)} alt="" />
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-4">
              <Link
                to="/$chapter/growth/shared/$id"
                params={{ chapter, id: person.id }}
                state={{ pressed: true }}
                className={`inline-flex min-h-control-dense w-fit max-w-full items-center text-body wrap-anywhere ${inSentence}`}
              >
                {person.name}
              </Link>
              <p className="text-body-sm text-ink-soft">
                {words.sharedOn(dayWithYear(new Date(person.sharedAt), zone))}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
