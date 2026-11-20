import { demoPeopleSchema } from '@nucleate/shared';
import { useState } from 'react';
import { ask, refusalOf, useAnswer } from '../api';
import { CouldNotLoad } from '../home-screen';
import { Button } from '../ui/button';
import { Centred } from '../ui/centred';
import { useToast } from '../ui/toast';
import { words } from './words';

// What the page asks the server. Not in the app's API client, which every build carries: these
// routes exist where this page does, in a build for the local app or the preview.
const demoPeople = async () => demoPeopleSchema.parse(await (await ask('/api/demo/people')).json());
const signInAs = (person: string) => ask(`/api/demo/session/${person}`, 'POST');

/** Why a press on a person did not sign anyone in, in the words that fit what went wrong. */
function whyNot(error: unknown) {
  // A browser that is offline cannot be told anything by the server: say that, and not that it failed.
  if (!navigator.onLine) return words.offline;
  return refusalOf(error) === 'not-found' ? words.noSuchPerson : words.failed;
}

function Words() {
  return (
    <div className="grid gap-8">
      <h1 className="text-title sm:text-title-lg">{words.title}</h1>
      <p className="text-body-sm text-ink-soft">{words.intro}</p>
    </div>
  );
}

/**
 * The demo page: everyone in the demo data, chapter by chapter, and one press to be signed in as
 * any of them, with no password and no email. Local app and preview only.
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
        showToast({ message: whyNot(error) });
      },
    );
  };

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
      </div>
    </Centred>
  );
}
