import { can, type Person } from '@nucleate/shared';
import {
  xpCorrectionDraftSchema,
  xpCorrectionLimits,
  xpCorrectionSchema,
  type XpCorrectionDraft,
} from '@nucleate/shared/xp-history';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useRef, useState } from 'react';
import { api, refusalOf, responseStatus } from '../api';
import { Notice } from '../home-screen';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { text, xpWords } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field, sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { PillChoice } from '../ui/pill-choice';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { useStoredDraft } from '../use-comment-draft';
import { useTabMember } from '../use-tab-member';
import { xpApi } from './xp-api';

const words = xpWords.correct;
const titleType = 'text-title sm:text-title-lg';
const directions = { adds: { name: words.adds }, takes: { name: words.takes } };

/** The form while its member is asked for: its own shape, in grey. */
const waiting = (
  <Card aria-busy>
    <div aria-hidden className="grid max-w-form grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.title, titleType)}
        {waitingLine(words.whose(text.home.title))}
      </div>
      {[words.direction, words.amount, words.reason].map((label) => (
        <div key={label} className="grid grid-cols-1 gap-8">
          {waitingLine(label)}
          {waitingBlock('h-control rounded-field')}
        </div>
      ))}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </Card>
);

/** A whole number from 1 to the most a correction moves, as typed, or nothing for anything else. */
function amountOf(typed: string): number | undefined {
  const amount = /^\d+$/.test(typed.trim()) ? Number(typed) : 0;
  return amount >= 1 && amount <= xpCorrectionLimits.most ? amount : undefined;
}

/**
 * The form of one correction. What is typed and chosen is kept in this browser for this lead and
 * this member until it is saved, so a reload loses nothing, and with it the id the correction is
 * sent under: sent again after an answer that never came, it is still one correction. Saved, the
 * lead is told what the member's ledger now holds, and is back among the people.
 */
function CorrectionForm({ person, onRefused }: { person: Person; onRefused: () => void }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const navigate = useNavigate();
  const showToast = useToast();
  const [draft, keep, clearSent] = useStoredDraft<XpCorrectionDraft>(
    `xp-correction:${chapter.slug}:${member.id}:${person.id}`,
    xpCorrectionDraftSchema,
  );
  const [wrong, setWrong] = useState<{ amount?: string; reason?: string; count: number }>();
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  const [amount, reason] = [useRef<HTMLInputElement>(null), useRef<HTMLTextAreaElement>(null)];
  const said = draft ?? { submissionId: '', adds: true, amount: '', reason: '' };
  const say = (more: Partial<XpCorrectionDraft>) => {
    keep({ ...said, submissionId: said.submissionId || crypto.randomUUID(), ...more });
    setWrong(undefined);
  };
  const toPeople = () => navigate({ to: '/$chapter/people', params: { chapter: chapter.slug } });

  async function save() {
    if (sending.current) return;
    const count = (wrong?.count ?? 0) + 1;
    const xp = amountOf(said.amount);
    const asked = xpCorrectionSchema.safeParse({
      xp: (xp ?? 1) * (said.adds ? 1 : -1),
      reason: said.reason,
    });
    if (xp === undefined || !asked.success) {
      setWrong({
        count,
        ...(xp === undefined && { amount: words.amountWrong }),
        ...(!asked.success && { reason: words.reasonMissing }),
      });
      (xp === undefined ? amount : reason).current?.focus();
      return;
    }
    sending.current = true;
    setSaving(true);
    try {
      const { submissionId } = said;
      const kept = await xpApi.correct(
        chapter.slug,
        member.id,
        person.id,
        submissionId,
        asked.data,
      );
      clearSent(submissionId);
      showToast({ message: words.saved(kept.xp, person.name) });
      await toPeople();
    } catch (error) {
      if ((await xpApi.refused(error)) === 'more-than-held') {
        setWrong({ count, amount: words.moreThanHeld(person.name) });
        amount.current?.focus();
      } else if (responseStatus(error) === 403) onRefused();
      else showToast({ message: words.notSaved });
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  return (
    <Card>
      <form
        noValidate
        className="grid max-w-form grid-cols-1 gap-24"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="grid grid-cols-1 gap-8">
          <h1 {...heading} className={titleType}>
            {words.title}
          </h1>
          <p className="text-body-sm wrap-anywhere text-ink-soft">{words.whose(person.name)}</p>
        </div>
        <PillChoice
          label={words.direction}
          name="direction"
          value={said.adds ? 'adds' : 'takes'}
          options={directions}
          onChange={(direction) => {
            say({ adds: direction === 'adds' });
          }}
        />
        <Field
          ref={amount}
          name="amount"
          label={words.amount}
          hint={words.amountHint}
          inputMode="numeric"
          autoComplete="off"
          value={said.amount}
          error={wrong?.amount}
          errorNumber={wrong?.count}
          steady
          onChange={(event) => {
            say({ amount: event.target.value });
          }}
        />
        <TextArea
          ref={reason}
          lines={1}
          name="reason"
          label={words.reason}
          hint={words.reasonHint(person.name)}
          maxLength={xpCorrectionLimits.reason}
          autoComplete="off"
          value={said.reason}
          error={wrong?.reason}
          errorNumber={wrong?.count}
          steady
          onKeyDown={sendOnEnter}
          onChange={(event) => {
            say({ reason: event.target.value });
          }}
        />
        <div className="flex flex-wrap gap-12">
          <Button type="submit" loading={saving} {...oncePerGesture()}>
            {words.save}
          </Button>
          <Button variant="secondary" onClick={() => void toPeople()}>
            {words.cancel}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** A card of one notice under a title, for an address where there is no form. */
const notice = (title: string, says: string) => (
  <Card>
    <Notice title={title}>
      <p className="text-body-sm text-ink-soft">{says}</p>
    </Notice>
  </Card>
);

/** The form for one member, once the chapter has said who they are; nobody for an address of nobody. */
function CorrectionOf({ id, onRefused }: { id: string; onRefused: () => void }) {
  const { chapter, member } = useMe();
  const read = useCallback(
    // A successful answer about a person is bound to this viewer by the Worker.
    async (slug: string, expected: string) => ({
      memberId: expected,
      data: await api.person(slug, id, expected),
    }),
    [id],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read);
  if (state.kind === 'checking') return waiting;
  if (state.kind === 'ready' && state.data.status !== 'removed')
    return <CorrectionForm person={state.data} onRefused={onRefused} />;
  if (state.kind === 'refused' && refusalOf(state.error) === 'failed')
    return (
      <Card className="grid grid-cols-1 gap-24">
        <h1 className={titleType}>{words.title}</h1>
        <NotLoaded says={words.failed} retry={guard.check} />
      </Card>
    );
  return notice(text.person.nobody, text.person.checkAddressHere);
}

/**
 * `/<chapter>/people/<id>/xp`: a lead's correction of another member's XP (story 8.1), which the
 * People page's Change leads to. The one permissions function says who may, and the server
 * refuses anybody else whatever a screen shows. A lead's own XP is another lead's to correct.
 */
export function XpCorrectionScreen({ id }: { id: string }) {
  const { member } = useMe();
  const [refused, setRefused] = useState(false);
  if (refused || !can(member, 'correct-xp'))
    return <NotForYourRole action="correct-xp" saidByTheServer={refused} />;
  if (id === member.id) return notice(words.own, words.ownSays);
  return (
    <CorrectionOf
      id={id}
      onRefused={() => {
        setRefused(true);
      }}
    />
  );
}
