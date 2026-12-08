import { can, dateIn, deviceTimeZone } from '@nucleate/shared';
import {
  newSeasonSchema,
  seasonDraftSchema,
  seasonLimits,
  type SeasonDraft,
} from '@nucleate/shared/rank';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { requiresAccessCheck, responseStatus, wasAnswered } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { rankWords } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { useStoredDraft } from '../use-comment-draft';
import { rankApi } from './rank-api';

const words = rankWords.start;
type Wrong = Partial<Record<'name' | 'first' | 'last', string>> & { count: number };

/**
 * The form of one season. What is typed is kept in this browser for this lead until it is
 * started or let go of with Cancel, with the id the season is sent under, so that one sent again
 * after an answer that never came is one season. The words are asked of the shared schema first,
 * each wrong one said under its field with the keyboard on the first; whether the first day has
 * passed is the chapter's clock's, which the server says. Started, refused because one is on, or
 * cancelled, the lead is back on Rank's season with the keyboard on its tab.
 */
function SeasonForm() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const navigate = useNavigate();
  const showToast = useToast();
  const [draft, keep, clearSent] = useStoredDraft<SeasonDraft>(
    `season:${chapter.slug}:${member.id}`,
    seasonDraftSchema,
  );
  const [wrong, setWrong] = useState<Wrong>();
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState(false);
  const sending = useRef(false);
  const fields = {
    name: useRef<HTMLInputElement>(null),
    first: useRef<HTMLInputElement>(null),
    last: useRef<HTMLInputElement>(null),
  };
  const today = dateIn(new Date(), deviceTimeZone());
  const said = draft ?? { submissionId: '', name: '', first: today, last: '' };
  const say = (more: Partial<SeasonDraft>) => {
    keep({ ...said, submissionId: said.submissionId || crypto.randomUUID(), ...more });
    setWrong(undefined);
  };
  const toRank = () =>
    navigate({
      to: '/$chapter/$place',
      params: { chapter: chapter.slug, place: 'rank' },
      state: { season: true },
    });
  const tell = (count: number, at: keyof typeof fields, why: string) => {
    setWrong({ count, [at]: why });
    fields[at].current?.focus();
  };

  async function save() {
    if (sending.current) return;
    const count = (wrong?.count ?? 0) + 1;
    // The id is kept before anything is sent, so that one sent again is sent under it.
    const id = said.submissionId || crypto.randomUUID();
    if (!said.submissionId) keep({ ...said, submissionId: id });
    const asked = newSeasonSchema.safeParse({
      id,
      name: said.name,
      first: said.first,
      last: said.last,
    });
    if (!asked.success) {
      const at = new Set(asked.error.issues.map(({ path }) => path[0]));
      const shown: Wrong = {
        count,
        ...(at.has('name') && { name: words.nameMissing }),
        ...(at.has('first') && { first: words.firstMissing }),
        ...(at.has('last') && { last: words.lastWrong }),
      };
      setWrong(shown);
      fields[shown.name ? 'name' : shown.first ? 'first' : 'last'].current?.focus();
      return;
    }
    sending.current = true;
    setSaving(true);
    try {
      await rankApi.start(chapter.slug, member.id, asked.data);
      clearSent(id);
      showToast({ message: words.started });
      await toRank();
    } catch (error) {
      const why = await rankApi.refused(error);
      if (why === 'past') tell(count, 'first', words.past);
      else if (why) {
        // One is on already, or this one was started as first sent: what is here is let go of.
        clearSent(id);
        showToast({ message: why === 'running' ? words.running : words.alreadySaved });
        await toRank();
      } else if (responseStatus(error) === 403 || requiresAccessCheck(error)) setRefused(true);
      else showToast({ message: wasAnswered(error) ? rankWords.notSaved : words.noAnswer });
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  if (refused) return <NotForYourRole action="run-seasons" saidByTheServer takesKeyboard />;
  const field = (at: keyof typeof fields) => ({
    ref: fields[at],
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
            {rankWords.startSeason}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <Field {...field('name')} hint={words.nameHint} maxLength={seasonLimits.name} />
        <Field {...field('first')} type="date" hint={words.firstHint(chapter.name)} />
        <Field {...field('last')} type="date" hint={words.lastHint} />
        <div className="flex flex-wrap gap-12">
          <Button type="submit" loading={saving} {...oncePerGesture()}>
            {words.save}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              // A lead who cancels lets go of what was typed.
              keep(undefined);
              void toRank();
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
 * `/<chapter>/seasons/new`: a lead's page that starts a season of Rank (story 8.4), which Rank's
 * Season tab leads to. The one permissions function says who may, and the server refuses anybody
 * else whatever a screen shows: anybody else is told the page is for leads.
 */
export function SeasonScreen() {
  const { member } = useMe();
  if (!can(member, 'run-seasons')) return <NotForYourRole action="run-seasons" />;
  return <SeasonForm />;
}
