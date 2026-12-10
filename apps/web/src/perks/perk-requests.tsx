import { dayOf } from '@nucleate/shared';
import type { PerkRequest, Perks } from '@nucleate/shared/perks';
import { useEffect, useRef, useState } from 'react';
import { photoAt } from '../api';
import { useMe } from '../shell/chapter';
import { perkWords as words } from '../text';
import { AskSheet } from '../ui/ask-sheet';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { KeyboardPlace } from '../ui/keyboard-place';
import { said, useChange, type Loaded } from './perk-change';
import { perksApi } from './perks-api';

/**
 * A lead's confirmation of one request, asked first, since it cannot be undone. Confirmed, the
 * button gives way to the sentence that says so, which takes the keyboard. Open as the page is
 * covered, the sheet is open again when it is back, on Cancel (`VerifiedPanel`); whichever way it
 * closes then, the keyboard comes back to Confirm, where it was not put elsewhere meanwhile.
 */
function Confirm({ request, loaded }: { request: PerkRequest; loaded: Loaded }) {
  const { chapter, member } = useMe();
  const change = useChange(loaded);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    const closed = wasOpen.current && !open;
    wasOpen.current = open;
    const at = document.activeElement;
    if (closed && (at === document.body || at?.closest('dialog:not([open])')))
      button.current?.focus();
  }, [open]);
  const confirm = async () => {
    setOpen(false);
    setSending(true);
    await change(() => perksApi.confirm(chapter.slug, member.id, request.id), words.confirmed);
    setSending(false);
  };
  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        dense
        loading={sending}
        onClick={() => {
          setOpen(true);
        }}
      >
        {words.confirm}
      </Button>
      <AskSheet
        open={open}
        asked={words.confirmAsk(request.perk, request.member.name)}
        onCancel={() => {
          setOpen(false);
        }}
        onConfirm={() => void confirm()}
      />
    </>
  );
}

/** One request: who asked for what and when, and Confirm, or who confirmed it and when. */
function RequestItem({
  request,
  perks,
  loaded,
}: {
  request: PerkRequest;
  perks: Perks;
  loaded: Loaded;
}) {
  const { chapter, member } = useMe();
  const day = (at: string) => dayOf(new Date(at), perks.timeZone);
  const { confirmed } = request;
  return (
    <li className="flex items-start gap-12 py-12 first:pt-0 last:pb-0">
      <Avatar
        size="small"
        name={request.member.name}
        src={photoAt(chapter.slug, request.member.photo)}
        alt=""
      />
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-8">
        <div className="grid grid-cols-1 gap-4">
          <p className="text-body-sm wrap-anywhere">
            {words.askedFor(request.member.name, request.perk)}
          </p>
          <p className="text-body-sm text-ink-soft">{words.askedOn(day(request.at))}</p>
        </div>
        <KeyboardPlace>
          {confirmed ? (
            said(
              confirmed.by.id === member.id
                ? words.youConfirmed(day(confirmed.at))
                : words.confirmedBy(confirmed.by.name, day(confirmed.at)),
            )
          ) : (
            <div className="grid justify-items-start">
              <Confirm request={request} loaded={loaded} />
            </div>
          )}
        </KeyboardPlace>
      </div>
    </li>
  );
}

/** The requests a lead may confirm, newest first, in a card of their own under the perks. */
export function Requests({ perks, loaded }: { perks: Perks; loaded: Loaded }) {
  return (
    <Card className="grid grid-cols-1 gap-16">
      <h2 className="text-title-sm">{words.requests}</h2>
      {perks.requests.length === 0 ? (
        <p className="text-body-sm text-ink-soft">{words.noRequests}</p>
      ) : (
        <ul aria-label={words.requests} className="grid grid-cols-1 divide-y divide-line">
          {perks.requests.map((request) => (
            <RequestItem key={request.id} request={request} perks={perks} loaded={loaded} />
          ))}
        </ul>
      )}
    </Card>
  );
}
