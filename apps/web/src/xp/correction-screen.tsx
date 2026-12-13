import { can, whoMay, type Person } from '@nucleate/shared';
import {
  xpCorrectionDraftSchema,
  xpCorrectionLimits,
  xpCorrectionSchema,
  type XpCorrectionDraft,
} from '@nucleate/shared/xp-history';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useRef, useState } from 'react';
import { api, refusalOf, requiresAccessCheck, responseStatus, wasAnswered } from '../api';
import { Notice } from '../home-screen';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { text } from '../text';
import { xpWords } from '../text/xp';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field, sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { PillChoice } from '../ui/pill-choice';
import { MemberChanged } from '../ui/member-changed';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { useStoredDraft } from '../use-comment-draft';
import { useTabMember } from '../use-tab-member';
import { xpApi } from './xp-api';

const words = xpWords.correct;
const titleType = 'text-title sm:text-title-lg';
const directions = { adds: { name: words.adds }, takes: { name: words.takes } };
/** A hint keeps the room of two lines on a phone, where its words may take two (`steady`). */
const hintType = 'text-body-sm max-sm:min-h-two-lines';

/**
 * The form while its member is asked for: its own layout, with a grey bar along each line of its
 * words and a grey block for each control, the hints and the buttons too, so that the card does
 * not grow when the form comes. Only the member's name is not known yet.
 */
const waiting = (
  <Card aria-busy>
    <div aria-hidden className="grid max-w-form grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.title, titleType)}
        {waitingLine(words.whose(text.home.title), 'text-body-sm wrap-anywhere')}
      </div>
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.direction)}
        <div className="flex flex-wrap gap-8">
          {[words.adds, words.takes].map((name) => (
            <div
              key={name}
              className="inline-flex h-control-dense items-center rounded-control bg-line px-16 text-body-sm"
            >
              <span className="invisible">{name}</span>
            </div>
          ))}
        </div>
      </div>
      {[
        [words.amount, words.amountHint],
        [words.reason, words.reasonHint],
      ].map(([label = '', hint = '']) => (
        <div key={label} className="grid grid-cols-1 gap-8">
          {waitingLine(label)}
          {waitingBlock('h-control rounded-field')}
          {waitingLine(hint, hintType)}
        </div>
      ))}
      <div className="flex flex-wrap gap-12">
        {waitingButton(words.save)}
        {waitingButton(words.cancel)}
      </div>
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </Card>
);

/** A whole number from 1 to the most a correction moves, as typed, or nothing for anything else. */
function amountOf(typed: string): number | undefined {
  const amount = /^\d+$/.test(typed.trim()) ? Number(typed) : 0;
  return amount >= 1 && amount <= xpCorrectionLimits.most ? amount : undefined;
}

type Guard = ReturnType<typeof useTabMember<Person>>['guard'];

/**
 * The form of one correction. What is typed and chosen is kept in this browser for this lead and
 * this member until it is saved or let go of with Cancel, so a reload loses nothing, and with it
 * the id the correction is sent under, which stays until what became of it is known. Sent again
 * after an answer that never came, it is one correction; changed and sent again, the server says
 * the one first sent stands, and none is made twice (review 2). Saved or cancelled, the lead is
 * back among the people with the keyboard on the member's Change; a refusal leaves it on the title
 * of the card that says why.
 */
function CorrectionForm({
  person,
  guard,
  onRefused,
}: {
  person: Person;
  guard: Guard;
  onRefused: () => void;
}) {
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
  // Back among the people, where the member's Change takes the keyboard.
  const toPeople = () =>
    navigate({
      to: '/$chapter/people',
      params: { chapter: chapter.slug },
      state: { changeOf: person.id },
    });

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
    const { submissionId } = said;
    try {
      const kept = await xpApi.correct(
        chapter.slug,
        member.id,
        person.id,
        submissionId,
        asked.data,
      );
      clearSent(submissionId);
      showToast({ message: words.saved(kept.xp) });
      await toPeople();
    } catch (error) {
      if (responseStatus(error) === 403) onRefused();
      else if (requiresAccessCheck(error)) guard.deny(error);
      else if ((await xpApi.refused(error)) === 'changed') {
        // A correction stands under this id, as it was first sent: what is here is let go of.
        clearSent(submissionId);
        showToast({ message: words.alreadySaved });
        await toPeople();
      } else showToast({ message: wasAnswered(error) ? words.notSaved : words.noAnswer });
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
          hint={words.reasonHint}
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
          <Button
            variant="secondary"
            onClick={() => {
              // A lead who cancels lets go of what was typed.
              keep(undefined);
              void toPeople();
            }}
          >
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
    return <CorrectionForm person={state.data} guard={guard} onRefused={onRefused} />;
  if (state.kind === 'changed' || (state.kind === 'refused' && responseStatus(state.error) === 401))
    return (
      <Card>
        <MemberChanged heading error={state.kind === 'refused' ? state.error : undefined} />
      </Card>
    );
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
 * refuses anybody else whatever a screen shows: a page for leads to anybody else, and to a lead at
 * their own address, that another lead corrects their XP.
 */
export function XpCorrectionScreen({ id }: { id: string }) {
  const { member } = useMe();
  const [refused, setRefused] = useState(false);
  if (refused || !whoMay('correct-xp').includes(member.role))
    return <NotForYourRole action="correct-xp" saidByTheServer={refused} takesKeyboard={refused} />;
  if (!can(member, 'correct-xp', { member: id })) return notice(words.own, words.ownSays);
  return (
    <CorrectionOf
      id={id}
      onRefused={() => {
        setRefused(true);
      }}
    />
  );
}
