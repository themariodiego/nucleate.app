import {
  deviceTimeZone,
  photoLimits,
  profileLimits,
  profileSchema,
  skillsFrom,
  timeZoneLabel,
  timeZones,
  type Me,
  type OwnProfile,
} from '@nucleate/shared';
import {
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from 'react';
import { api, photoAt, wasAnswered } from '../api';
import { KeepMe } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Select } from '../ui/select';
import { useToast } from '../ui/toast';
import { asDataUrl, smallPhoto } from './photo';

const words = text.profile;
type Chapter = Me['chapter'];

/**
 * The member's photo, with the ways to add, change and remove it. A change is shown at once and
 * sent at once, apart from the rest of the form. If the server refuses it, the photo before it
 * comes back and a toast says so; if no answer comes, the server may have made the change, so it
 * is asked what it keeps and that is shown. A file that cannot be a photo is not sent: a sentence
 * under the buttons says why. `name` is the member's name as it is kept, for the letters.
 */
function PhotoField({
  chapter,
  member,
  name,
}: {
  chapter: Chapter;
  member: OwnProfile;
  name: string;
}) {
  const [shown, setShown] = useState(photoAt(chapter.slug, member.photo));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const photoButton = useRef<HTMLButtonElement>(null);
  const note = useId();
  const showToast = useToast();

  // What the server keeps is told to the chapter's shell, which shows it in the rail and the sheet.
  const keep = useContext(KeepMe);
  const change = (next: string | undefined, send: () => Promise<string | null>) => {
    const before = shown;
    setShown(next);
    setBusy(true);
    send()
      .then((photo) => {
        keep({ photo });
      })
      .catch(async (error: unknown) => {
        if (wasAnswered(error)) {
          setShown(before);
          showToast({ message: words.photoNotSaved });
          return;
        }
        const kept = await api.me(chapter.slug).catch(() => undefined);
        setShown(kept ? photoAt(chapter.slug, kept.member.photo) : before);
        if (kept) keep({ photo: kept.member.photo });
        showToast({ message: kept ? words.photoAsKept : words.photoUnknown });
      })
      .finally(() => {
        setBusy(false);
      });
  };
  const choose = async (file: File | undefined) => {
    if (!file) return;
    const jpeg = await smallPhoto(file);
    if (typeof jpeg === 'string') {
      const megabytes = photoLimits.mostChosen / 1_000_000;
      setProblem(jpeg === 'too-large' ? words.tooLarge(megabytes) : words.notAPhoto);
      return;
    }
    setProblem(undefined);
    change(await asDataUrl(jpeg), () => api.sendPhoto(chapter.slug, jpeg));
  };

  return (
    <div className="grid grid-cols-1 gap-8">
      {/* The photo and its two buttons, one above the other, keep one place from the first moment:
          the room of "Remove photo" is kept while there is nothing to remove, below the photo and
          the first button, which share a top line. */}
      <div className="flex items-start gap-16">
        <Avatar name={name} src={shown} alt={words.photo} />
        <div className="grid min-w-0 justify-items-start gap-8">
          <Button
            ref={photoButton}
            name="photo"
            variant="secondary"
            dense
            loading={busy}
            aria-describedby={note}
            onClick={() => input.current?.click()}
          >
            {shown ? words.changePhoto : words.addPhoto}
          </Button>
          <div className={shown && !busy ? '' : 'invisible'}>
            <Button
              variant="quiet"
              dense
              onClick={() => {
                // The button goes as it is pressed: the keyboard goes to the one that adds a photo.
                photoButton.current?.focus();
                change(undefined, () => api.removePhoto(chapter.slug).then(() => null));
              }}
            >
              {words.removePhoto}
            </Button>
          </div>
        </div>
      </div>
      {/* The browser's own way to choose a file, pressed through the button above. */}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={words.addPhoto}
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {problem ? (
        <p key={problem} id={note} role="alert" className="text-body-sm text-red-ink">
          {problem}
        </p>
      ) : (
        <p id={note} className="text-body-sm text-ink-soft">
          {words.photoHint}
        </p>
      )}
    </div>
  );
}

/** A choice from the browser's own menu, with its label above it and a line of help under it. */
function Choice<Value extends string>({
  label,
  hint,
  ...rest
}: {
  label: string;
  hint: string;
  name: string;
  value: Value;
  options: Record<Value, string>;
  onChange: (value: Value) => void;
}) {
  const [id, note] = [useId(), useId()];
  return (
    <div className="grid grid-cols-1 gap-8">
      <label htmlFor={id} className="text-body-sm">
        {label}
      </label>
      <Select
        id={id}
        label={label}
        aria-describedby={note}
        name={rest.name}
        value={rest.value}
        options={rest.options}
        onChange={(event) => {
          rest.onChange(event.target.value as Value);
        }}
      />
      {/* A hint can hold an address, which breaks inside the card. */}
      <p id={note} className="text-body-sm break-words text-ink-soft">
        {hint}
      </p>
    </div>
  );
}

/** A profile as its fields hold it: the skills as a list typed with commas. */
const asTyped = (member: OwnProfile) => ({
  name: member.name,
  line: member.line,
  work: member.work,
  skills: member.skills.join(', '),
  wants: member.wants.join(', '),
  // Null until the member chooses one: the menu shows the device's, which is not saved for them.
  timeZone: member.timeZone,
  showEmail: member.showEmail,
});

type Wrong = Partial<Record<'name' | 'skills' | 'wants', string | undefined>>;

/**
 * What a member says of themselves in one chapter, and saves with one button. `first` is the step
 * before every screen of a chapter on their first sign-in there: only the name is needed, and no
 * time zone is saved for them. Otherwise the form also has the time zone and who sees the email.
 *
 * Saving keeps what was typed whatever happens: a refusal or a lost answer is a toast, and the
 * fields stay as they are, so that pressing Save again is all it takes. Two quick presses save once.
 */
export function ProfileForm({
  chapter,
  member,
  first = false,
  start,
  onSaved,
  children,
}: {
  chapter: Chapter;
  member: OwnProfile;
  first?: boolean;
  /** The part of the form that a first step of a place named: the keyboard starts there. */
  start?: string;
  onSaved: (saved: OwnProfile) => void;
  /** What stands beside the button that saves. */
  children?: ReactNode;
}) {
  const [said, setSaid] = useState(asTyped(member));
  const [keptName, setKeptName] = useState(member.name);
  const [wrong, setWrong] = useState<Wrong>({});
  const [tries, setTries] = useState(0);
  const [saving, setSaving] = useState(false);
  const underWay = useRef(false);
  const fields = {
    name: useRef<HTMLInputElement>(null),
    skills: useRef<HTMLInputElement>(null),
    wants: useRef<HTMLInputElement>(null),
  };
  const showToast = useToast();
  // On the first sign-in the name is what is asked: the keyboard starts there, and the step stays
  // at its top, with its title and who the person is signed in as.
  useEffect(() => {
    if (first) fields.name.current?.focus({ preventScroll: true });
  }, [first]);
  // Each control has the name of its part. The keyboard brings it into view, clear of the edges.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const part = start && form.current?.elements.namedItem(start);
    if (part instanceof HTMLElement) part.focus();
  }, [start]);
  const shownZone = said.timeZone ?? deviceTimeZone();
  const zones = useMemo(
    // By the words they are read in, so that typing a place's first letters finds it.
    (): Record<string, string> =>
      Object.fromEntries(
        timeZones(shownZone)
          .map((zone): [string, string] => [zone, timeZoneLabel(zone)])
          .sort(([, one], [, other]) => one.localeCompare(other)),
      ),
    [shownZone],
  );

  const typed = (part: 'name' | 'line' | 'work' | 'skills' | 'wants') => ({
    name: part,
    value: said[part],
    onChange: (event: { target: { value: string } }) => {
      setSaid({ ...said, [part]: event.target.value });
    },
  });
  const save = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (underWay.current) return;
    const asked = profileSchema.safeParse({
      ...said,
      skills: skillsFrom(said.skills),
      wants: skillsFrom(said.wants),
    });
    setTries(tries + 1);
    if (!asked.success) {
      const parts = new Set(asked.error.issues.map(({ path: [part] }) => part));
      const many = words.tooManySkills(profileLimits.skills, profileLimits.skill);
      setWrong({
        name: parts.has('name') ? words.noName : undefined,
        skills: parts.has('skills') ? many : undefined,
        wants: parts.has('wants') ? many : undefined,
      });
      const firstWrong = (['name', 'skills', 'wants'] as const).find((part) => parts.has(part));
      if (firstWrong) fields[firstWrong].current?.focus();
      return;
    }
    setWrong({});
    underWay.current = true;
    setSaving(true);
    api
      .saveProfile(chapter.slug, asked.data)
      .then(
        (saved) => {
          if (!first) showToast({ message: words.saved });
          // The fields say what was kept from here on: a name trimmed, each skill once.
          setSaid(asTyped(saved));
          setKeptName(saved.name);
          onSaved(saved);
        },
        (error: unknown) => {
          showToast({ message: wasAnswered(error) ? words.notSaved : words.noAnswer });
        },
      )
      .finally(() => {
        underWay.current = false;
        setSaving(false);
      });
  };

  return (
    <form
      ref={form}
      aria-label={words.title}
      noValidate
      onSubmit={save}
      className="grid grid-cols-1 gap-24"
    >
      <PhotoField chapter={chapter} member={member} name={keptName} />
      <Field
        ref={fields.name}
        label={words.name}
        autoComplete="name"
        maxLength={profileLimits.name}
        error={wrong.name}
        errorNumber={tries}
        {...typed('name')}
      />
      <Field
        label={words.line}
        hint={words.lineHint}
        maxLength={profileLimits.line}
        {...typed('line')}
      />
      <Field label={words.work} maxLength={profileLimits.work} {...typed('work')} />
      <Field
        ref={fields.skills}
        label={words.skills}
        hint={words.skillsHint}
        error={wrong.skills}
        errorNumber={tries}
        steady
        {...typed('skills')}
      />
      <Field
        ref={fields.wants}
        label={words.wants}
        hint={words.skillsHint}
        error={wrong.wants}
        errorNumber={tries}
        steady
        {...typed('wants')}
      />
      {!first && (
        <>
          <Choice
            name="timeZone"
            label={words.timeZone}
            hint={words.timeZoneHint}
            value={shownZone}
            options={zones}
            onChange={(timeZone) => {
              setSaid({ ...said, timeZone });
            }}
          />
          <Choice
            name="showEmail"
            label={words.emailSeenBy}
            hint={words.emailHint(member.email)}
            value={said.showEmail ? 'members' : 'only-me'}
            options={{ 'only-me': words.onlyYou, members: words.members(chapter.name) }}
            onChange={(choice) => {
              setSaid({ ...said, showEmail: choice === 'members' });
            }}
          />
        </>
      )}
      <div className="grid grid-cols-1 gap-12">
        <Button type="submit" loading={saving}>
          {first ? words.saveFirst : words.save}
        </Button>
        {children}
      </div>
    </form>
  );
}
