import { demoPeopleSchema } from '@nucleate/shared';
import { useEffect, useRef, useState } from 'react';
import { ask, refusalOf, useAnswer } from '../api';
import { CouldNotLoad } from '../home-screen';
import { Button } from '../ui/button';
import { Centred } from '../ui/centred';
import { Field } from '../ui/field';
import { giveKeyboardTo } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { BackLink } from './demo-link';
import { words } from './words';

// What the page asks the server. Not in the app's API client, which every build carries: these
// routes exist where this page does, in a build for the local app or the preview.
const demoPeople = async () => demoPeopleSchema.parse(await (await ask('/api/demo/people')).json());
const signInAs = (person: string) => ask(`/api/demo/session/${person}`, 'POST');
const sendCode = (code: string) => ask('/api/demo/code', 'POST', code);

/** Why a press on a person did not sign anyone in, in the words that fit what went wrong. */
function whyNot(error: unknown) {
  // A browser that is offline cannot be told anything by the server: say that, and not that it failed.
  if (!navigator.onLine) return words.offline;
  return refusalOf(error) === 'not-found' ? words.noSuchPerson : words.failed;
}

/** Why a typed code opened nothing, in the words that fit what went wrong. */
function whyShut(error: unknown) {
  if (!navigator.onLine) return words.offline;
  return refusalOf(error) === 'signed-out' ? words.code.wrong : words.failed;
}

/**
 * The page's title and the sentence under it. With `takesKeyboard` the title takes the keyboard
 * when it is drawn: the screen before this one is gone, and the keyboard is never left on nothing.
 * A title is no control, so it shows no ring, and Tab goes on from it into the screen.
 */
function Words({
  intro = words.intro,
  takesKeyboard = false,
}: {
  intro?: string;
  takesKeyboard?: boolean;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takesKeyboard) title.current?.focus();
  }, [takesKeyboard]);
  return (
    <div className="grid gap-8">
      <h1
        ref={title}
        tabIndex={takesKeyboard ? -1 : undefined}
        className="text-title outline-none sm:text-title-lg"
      >
        {words.title}
      </h1>
      <p className="text-body-sm text-ink-soft">{intro}</p>
    </div>
  );
}

/**
 * The room the code's form takes, with nothing in it: what the card holds while it is not yet
 * known whether this browser gets the form or the people (docs/DESIGN.md, section 4). It has no
 * field and no button, seen or unseen, so nothing takes the keyboard before the form is there.
 */
function RoomForTheForm() {
  return (
    <div aria-hidden className="invisible grid gap-24">
      <Words intro={words.shut} />
      <div className="grid gap-8">
        <span className="text-body-sm">{words.code.label}</span>
        <div className="h-control" />
        <p className="text-body-sm max-sm:min-h-two-lines">{words.code.hint}</p>
      </div>
      <div className="grid gap-8">
        <div className="h-control" />
        <div className="h-control-dense" />
      </div>
    </div>
  );
}

/**
 * What the demo page shows where the door has a code and this browser has not typed it yet, which
 * is on the preview: a field for the code, and nobody's name. `onOpened` is called once the server
 * has taken the code. `changed` says the form is shown because the code is no longer the one this
 * browser typed, and the form says so.
 *
 * What is wrong with a try is said under the field, as an alert, so it is read out however the
 * form was sent. Then the keyboard goes to the field, once the sentence is drawn, so that the next
 * try can be typed at once. While a try is on its way the hint stands there again.
 */
function CodeForm({ onOpened, changed }: { onOpened: () => void; changed: boolean }) {
  const [typed, setTyped] = useState('');
  const [sending, setSending] = useState(false);
  // An object of its own for each refusal, so that the same sentence twice is two refusals.
  const [refused, setRefused] = useState<{ why: string } | undefined>(
    changed ? { why: words.code.changed } : undefined,
  );
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (refused) giveKeyboardTo(field.current);
  }, [refused]);
  const refuse = (why: string) => {
    setSending(false);
    setRefused({ why });
  };
  const send = () => {
    if (sending) return;
    // A code is small letters and digits in groups of four. A phone's keyboard may have made a
    // capital, and a person a space where a hyphen belongs, or none: the form forgives all three.
    const symbols = typed.toLowerCase().replace(/[^0-9a-z]/g, '');
    const code = symbols.replace(/(.{4})(?=.)/g, '$1-');
    if (!code) {
      refuse(words.code.none);
      return;
    }
    setRefused(undefined);
    setSending(true);
    sendCode(code).then(onOpened, (error: unknown) => {
      refuse(whyShut(error));
    });
  };
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="grid gap-24"
    >
      <Words intro={words.shut} />
      <Field
        ref={field}
        label={words.code.label}
        hint={words.code.hint}
        error={refused?.why}
        steady
        name="code"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
      />
      <div className="grid gap-8">
        <Button type="submit" loading={sending}>
          {words.code.open}
        </Button>
        <BackLink />
      </div>
    </form>
  );
}

/**
 * The demo page: everyone in the demo data, chapter by chapter, and one press to be signed in as
 * any of them, with no password and no email. Local app and preview only. On the preview it asks
 * for the door's code first, once on each device (answer A18).
 */
export default function DemoDoor() {
  const chapters = useAnswer(demoPeople);
  const [entering, setEntering] = useState<string>();
  // What is known of the door beyond the server's last answer: nothing yet, that this browser has
  // just typed the code, or that a press was refused because the code has changed since.
  const [door, setDoor] = useState<'unknown' | 'opened' | 'changed'>('unknown');
  const showToast = useToast();
  const enter = (person: string) => {
    setEntering(person);
    signInAs(person).then(
      // The way in takes a signed-in person on to their chapter.
      () => {
        location.assign('/');
      },
      (error: unknown) => {
        setEntering(undefined);
        if (navigator.onLine && refusalOf(error) === 'signed-out') {
          setDoor('changed');
          chapters.retry();
        } else showToast({ message: whyNot(error) });
      },
    );
  };

  if (chapters.state === 'refused' && chapters.refusal === 'signed-out') {
    const opened = () => {
      setDoor('opened');
      chapters.retry();
    };
    return (
      <Centred>
        <CodeForm onOpened={opened} changed={door === 'changed'} />
      </Centred>
    );
  }
  if (chapters.state === 'refused') return <CouldNotLoad retry={chapters.retry} />;
  if (chapters.state === 'loading' && door !== 'opened') {
    return (
      <Centred busy>
        <RoomForTheForm />
      </Centred>
    );
  }
  if (chapters.state === 'loading') {
    // The code was taken, so the people follow: their page in grey, with the room they take.
    return (
      <Centred busy>
        <div aria-hidden className="grid gap-24">
          <Words />
          {/* A bar for each person: two chapters of five. */}
          {[0, 1].map((chapter) => (
            <div key={chapter} className="grid gap-8">
              <div className="h-control-dense" />
              {[0, 1, 2, 3, 4].map((person) => (
                <div key={person} className="h-control-dense rounded-control bg-line" />
              ))}
            </div>
          ))}
          {/* The room of the way back. */}
          <div className="h-control-dense" />
        </div>
      </Centred>
    );
  }
  return (
    <Centred>
      <div className="grid gap-24">
        <Words takesKeyboard={door === 'opened'} />
        {chapters.data.map(({ slug, name, people }) => (
          <section key={slug} aria-labelledby={`demo-${slug}`} className="grid gap-8">
            <h2 id={`demo-${slug}`} className="flex h-control-dense items-center text-title-sm">
              {name}
            </h2>
            {people.map(({ person, name: who, role }) => (
              <Button
                key={person}
                variant="secondary"
                dense
                loading={entering === person}
                onClick={() => {
                  if (!entering) enter(person);
                }}
              >
                {words.person(who, role)}
              </Button>
            ))}
          </section>
        ))}
        <BackLink />
      </div>
    </Centred>
  );
}
