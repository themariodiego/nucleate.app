import { can } from '@nucleate/shared';
import {
  newPerkSchema,
  perkDraftSchema,
  perkLimits,
  type NewPerk,
  type PerkDraft,
} from '@nucleate/shared/perks';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { responseStatus, wasAnswered } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { perkWords } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field, sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { PillChoice } from '../ui/pill-choice';
import { useToast } from '../ui/toast';
import { useStoredDraft } from '../use-comment-draft';
import { perksApi } from './perks-api';

const words = perkWords.form;
type At = 'name' | 'what' | 'xp';
type Wrong = Partial<Record<At, string>> & { count: number };
const blank: PerkDraft = {
  submissionId: '',
  name: '',
  what: '',
  by: 'xp',
  role: 'coordinator',
  xp: '',
};

/** The rule the form says, as the shared schema takes it: XP as typed, which it refuses unless whole. */
const ruleOf = ({ by, role, xp }: Omit<PerkDraft, 'submissionId'>) =>
  by === 'role' ? { by, role } : { by, xp: xp.trim() === '' ? undefined : Number(xp) };

/**
 * The form of one perk. What is typed is kept in this browser for this lead until it is listed
 * or let go of with Cancel, with the id the perk is sent under, so that one sent again after an
 * answer that never came is one perk. The words are asked of the shared schema first, each wrong
 * one said under its field with the keyboard on the first, an emptied XP field included. Listed
 * or cancelled, the lead is back on Perks, whose title takes the keyboard.
 */
function PerkForm() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const navigate = useNavigate();
  const showToast = useToast();
  const [draft, keep, clearSent] = useStoredDraft<PerkDraft>(
    `perk:${chapter.slug}:${member.id}`,
    perkDraftSchema,
  );
  const [wrong, setWrong] = useState<Wrong>();
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState(false);
  const sending = useRef(false);
  const fields = {
    name: useRef<HTMLInputElement>(null),
    what: useRef<HTMLTextAreaElement>(null),
    xp: useRef<HTMLInputElement>(null),
  };
  const said = draft ?? blank;
  const say = (more: Partial<PerkDraft>) => {
    keep({ ...said, submissionId: said.submissionId || crypto.randomUUID(), ...more });
    setWrong(undefined);
  };
  const toPerks = () =>
    navigate({
      to: '/$chapter/perks',
      params: { chapter: chapter.slug },
      state: { pressed: true },
    });

  /**
   * Sends the perk, and says what became of it. An id that was a perk's already, with other words,
   * was one this page listed before and never heard back about: what is here now is another
   * perk, sent once more under an id of its own.
   */
  async function send(perk: NewPerk): Promise<void> {
    try {
      await perksApi.list(chapter.slug, member.id, perk);
      clearSent(perk.id);
      showToast({ message: words.listed });
      await toPerks();
    } catch (error) {
      if ((await perksApi.refused(error)) === 'changed') {
        const again = { ...perk, id: crypto.randomUUID() };
        keep({ ...said, submissionId: again.id });
        await send(again);
      } else if (responseStatus(error) === 403) setRefused(true);
      else showToast({ message: wasAnswered(error) ? perkWords.notSaved : words.noAnswer });
    }
  }

  async function save() {
    if (sending.current) return;
    const count = (wrong?.count ?? 0) + 1;
    const id = said.submissionId || crypto.randomUUID();
    keep({ ...said, submissionId: id });
    const asked = newPerkSchema.safeParse({
      id,
      name: said.name,
      what: said.what,
      rule: ruleOf(said),
    });
    if (!asked.success) {
      const at = new Set(asked.error.issues.map(({ path }) => path[0]));
      const shown: Wrong = {
        count,
        ...(at.has('name') && { name: words.nameMissing }),
        ...(at.has('what') && { what: words.whatMissing }),
        ...(at.has('rule') && { xp: words.xpWrong(perkLimits.xp) }),
      };
      setWrong(shown);
      fields[shown.name ? 'name' : shown.what ? 'what' : 'xp'].current?.focus();
      return;
    }
    sending.current = true;
    setSaving(true);
    try {
      await send(asked.data);
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  if (refused) return <NotForYourRole action="offer-perks" saidByTheServer takesKeyboard />;
  const noted = (at: At) => ({
    name: at,
    label: words[at],
    value: said[at],
    error: wrong?.[at],
    errorNumber: wrong?.count,
    steady: true,
    autoComplete: 'off',
    onChange: (event: { target: { value: string } }) => {
      say({ [at]: event.target.value });
    },
  });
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
          <h1 {...heading} className="text-title sm:text-title-lg">
            {perkWords.listPerk}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <Field
          {...noted('name')}
          ref={fields.name}
          hint={words.nameHint(perkLimits.name)}
          maxLength={perkLimits.name}
        />
        <TextArea
          {...noted('what')}
          ref={fields.what}
          lines={1}
          onKeyDown={sendOnEnter}
          hint={words.whatHint(perkLimits.what)}
          maxLength={perkLimits.what}
        />
        <PillChoice
          name="by"
          label={words.how}
          value={said.by}
          options={words.by}
          onChange={(by) => {
            say({ by });
          }}
        />
        {said.by === 'role' ? (
          <PillChoice
            name="role"
            label={words.role}
            hint={words.roleHint}
            value={said.role}
            options={words.roles}
            onChange={(role) => {
              say({ role });
            }}
          />
        ) : (
          <Field
            {...noted('xp')}
            ref={fields.xp}
            type="number"
            inputMode="numeric"
            min={1}
            max={perkLimits.xp}
            step={1}
            hint={words.xpHint}
          />
        )}
        <div className="flex flex-wrap gap-12">
          <Button type="submit" loading={saving} {...oncePerGesture()}>
            {words.save}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              // A lead who cancels lets go of what was typed.
              keep(undefined);
              void toPerks();
            }}
          >
            {words.cancel}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/**
 * `/<chapter>/perks/new`: a lead's page that lists a perk (story 8.5), which Perks leads to. The
 * one permissions function says who may, and the server refuses anybody else whatever a screen
 * shows: anybody else is told the page is for leads.
 */
export function PerkScreen() {
  const { member } = useMe();
  if (!can(member, 'offer-perks')) return <NotForYourRole action="offer-perks" />;
  return <PerkForm />;
}
