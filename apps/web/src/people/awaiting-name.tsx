import { awaitingNameSchema } from '@nucleate/shared';
import { useLayoutEffect, useState } from 'react';
import { ask } from '../api';
import { peopleWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { keyboardIsOnPage, oncePerGesture } from '../ui/keyboard';
import type { useMemberFocus } from '../ui/member-focus';
import { MemberChanged } from '../ui/member-changed';
import { useToast } from '../ui/toast';
import { useTabMember } from '../use-tab-member';

const words = peopleWords;
async function read(chapter: string, member: string) {
  const reply = await ask('/api/c/' + chapter + '/people?awaitingName=1', 'GET', undefined, {
    'X-Expected-Member': member,
  });
  const list = awaitingNameSchema.parse(await reply.json());
  return { memberId: list.memberId, data: list.members };
}

export function AwaitingName({
  chapter,
  member,
  verified,
  focus: { remember, restore },
  returnFocus,
}: {
  chapter: string;
  member: string;
  verified: boolean;
  focus: ReturnType<typeof useMemberFocus>;
  returnFocus: () => void;
}) {
  const { state, guard } = useTabMember(chapter, member, read, remember);
  const [chosen, setChosen] = useState<string>();
  const [saving, setSaving] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const toast = useToast();
  useLayoutEffect(() => {
    if (!verified) return;
    restore(state.kind, () => {
      returnFocus();
      return true;
    });
  }, [state, restore, returnFocus, verified]);
  async function remove(id: string, reference: string) {
    const ticket = guard.ticket();
    if (!ticket || saving) return;
    setSaving(reference);
    try {
      await ask('/api/c/' + chapter + '/people/' + encodeURIComponent(id), 'PATCH', {
        status: 'removed',
        awaitingName: true,
        expectedMember: member,
        reference,
      });
      await ticket.resume(() => {
        setChosen(undefined);
        setFailed(undefined);
        const group = document.activeElement?.closest<HTMLElement>('[data-member-focus-group]');
        if (keyboardIsOnPage() || group?.dataset.memberFocusGroup === reference) returnFocus();
        toast({ message: words.membershipRemoved });
        guard.check();
      });
    } catch (error) {
      ticket.report(error);
      await ticket.resume(() => {
        setFailed(reference);
        // If another tab already removed or replaced this registration, the verified list wins.
        guard.check();
      });
    } finally {
      setSaving(undefined);
    }
  }
  if (!verified) return null;
  if (state.kind === 'changed')
    return (
      <Card>
        <MemberChanged />
      </Card>
    );
  if (state.kind === 'refused')
    return (
      <Card>
        <NotLoaded says={words.awaitingReadFailed} retry={guard.check} />
      </Card>
    );
  if (state.kind !== 'ready' || !state.data.length) return null;
  return (
    <Card className="grid gap-16">
      <div className="grid gap-8">
        <h2 className="text-title-sm">{words.awaitingName}</h2>
        <p className="text-body-sm text-ink-soft">{words.awaitingHelp}</p>
      </div>
      <ul className="divide-y divide-line">
        {state.data.map(({ id, reference }) => {
          const label = words.registration(reference);
          const retry = failed === reference;
          const armed = chosen === reference;
          return (
            <li key={reference} data-member-focus-group={reference} className="grid gap-8 py-12">
              <div className="flex flex-wrap items-center justify-between gap-12">
                <span className="min-w-0 wrap-anywhere">{label}</span>
                <div className="flex flex-wrap gap-8">
                  <Button
                    data-member-focus={reference}
                    variant={armed ? 'primary' : 'secondary'}
                    aria-label={armed || retry ? undefined : words.removeAwaiting(label)}
                    loading={saving === reference}
                    aria-disabled={Boolean(saving)}
                    {...oncePerGesture(() => {
                      if (armed || retry) void remove(id, reference);
                      else {
                        setFailed(undefined);
                        setChosen(reference);
                      }
                    })}
                  >
                    {retry
                      ? text.load.retry
                      : armed
                        ? words.confirmAwaiting
                        : words.removeMembership}
                  </Button>
                  {armed && (
                    <Button
                      variant="quiet"
                      data-member-focus={reference + '-cancel'}
                      aria-disabled={Boolean(saving)}
                      onClick={(e) => {
                        const first = e.currentTarget.previousElementSibling;
                        if (first instanceof HTMLElement) first.focus();
                        setChosen(undefined);
                        setFailed(undefined);
                      }}
                    >
                      {words.cancelAwaiting}
                    </Button>
                  )}
                </div>
              </div>
              {retry && (
                <p role="alert" className="text-body-sm">
                  {words.removeFailed}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
