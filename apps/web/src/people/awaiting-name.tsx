import { awaitingNameSchema } from '@nucleate/shared';
import { useState } from 'react';
import { ask } from '../api';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { oncePerGesture } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { useTabMember } from '../use-tab-member';

const words = text.people;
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
  returnFocus,
}: {
  chapter: string;
  member: string;
  returnFocus: () => void;
}) {
  const { state, guard } = useTabMember(chapter, member, read);
  const [chosen, setChosen] = useState<string>();
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  async function remove(id: string) {
    const ticket = guard.ticket();
    if (!ticket || saving) return;
    setSaving(true);
    try {
      await ask('/api/c/' + chapter + '/people/' + encodeURIComponent(id), 'PATCH', {
        status: 'removed',
        awaitingName: true,
        expectedMember: member,
      });
      await ticket.resume(() => {
        setChosen(undefined);
        returnFocus();
        toast({ message: words.membershipRemoved });
        guard.check();
      });
    } catch {
      await ticket.resume(() => {
        setChosen(undefined);
        returnFocus();
        toast({ message: words.removeFailed });
        guard.check();
      });
    } finally {
      setSaving(false);
    }
  }
  if (state.kind === 'refused')
    return (
      <Card>
        <NotLoaded says={words.notLoaded} retry={guard.check} />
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
        {state.data.map(({ id, email }) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-12 py-12">
            <span className="min-w-0 wrap-anywhere">{email ?? id}</span>
            <div className="flex flex-wrap gap-8">
              <Button
                variant={chosen === id ? 'primary' : 'secondary'}
                aria-label={chosen === id ? undefined : words.removeAwaiting(email ?? id)}
                loading={saving && chosen === id}
                aria-disabled={saving}
                {...oncePerGesture(() => {
                  if (chosen === id) void remove(id);
                  else setChosen(id);
                })}
              >
                {chosen === id ? words.confirmAwaiting : words.removeMembership}
              </Button>
              {chosen === id && (
                <Button
                  variant="quiet"
                  aria-disabled={saving}
                  onClick={(e) => {
                    const first = e.currentTarget.previousElementSibling;
                    if (first instanceof HTMLElement) first.focus();
                    setChosen(undefined);
                  }}
                >
                  {words.cancelAwaiting}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
