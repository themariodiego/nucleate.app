import { demoPeopleSchema } from '@nucleate/shared';
import { useRef, useState } from 'react';
import { ask, refusalOf, useAnswer } from '../api';
import { CouldNotLoad } from '../home-screen';
import { Button } from '../ui/button';
import { Centred } from '../ui/centred';
import { Field } from '../ui/field';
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
  const refusal = refusalOf(error);
  if (refusal === 'signed-out') return words.code.wrong;
  return refusal === 'too-often' ? words.code.tooMany : words.failed;
}

function Words({ intro = words.intro }: { intro?: string }) {
  return (
    <div className="grid gap-8">
      <h1 className="text-title sm:text-title-lg">{words.title}</h1>
      <p className="text-body-sm text-ink-soft">{intro}</p>
    </div>
  );
}

/**
 * What the demo page shows where the door has a code and this browser has not typed it yet, which
 * is on the preview: a field for the code, and nobody's name. `onOpened` is called once the server
 * has taken the code. What is wrong with a try is said under the field, and the keyboard goes back
 * to the field, so that it is read out and the next try can be typed at once.
 */
function CodeForm({ onOpened }: { onOpened: () => void }) {
  const [typed, setTyped] = useState('');
  const [sending, setSending] = useState(false);
  const [wrong, setWrong] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const refuse = (why: string) => {
    setSending(false);
    setWrong(why);
    field.current?.focus();
  };
  const send = () => {
    if (sending) return;
    const code = typed.trim();
    if (!code) {
      refuse(words.code.none);
      return;
    }
    setWrong(undefined);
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
        error={wrong}
        name="code"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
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
        // The door's code has changed since this page named its people: back to the field.
        if (navigator.onLine && refusalOf(error) === 'signed-out') chapters.retry();
        else showToast({ message: whyNot(error) });
      },
    );
  };

  if (chapters.state === 'refused' && chapters.refusal === 'signed-out') {
    return (
      <Centred>
        <CodeForm onOpened={chapters.retry} />
      </Centred>
    );
  }
  if (chapters.state === 'refused') return <CouldNotLoad retry={chapters.retry} />;
  if (chapters.state === 'loading') {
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
        <Words />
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
