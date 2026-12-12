import { connectorScopes, type ConnectorScope } from '@nucleate/shared';
import { normalizeConnectorScopes } from '@nucleate/shared/connector';
import { BookOpen, CheckSquare, User, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, refusalOf, useAnswer } from '../api';
import { CouldNotLoad, Notice } from '../home-screen';
import { Bar } from '../ui/skeleton';
import { text } from '../text';
import { Button } from '../ui/button';
import { Centred } from '../ui/centred';
import { Icon } from '../ui/icon';
import { useToast } from '../ui/toast';
import { forgetRequest, keepRequest } from './pending';

async function requestToConnect(slug?: string) {
  const { chapters } = await api.session();
  if (chapters.length > 1 && !slug) return { chapters };
  const chapter = slug ? chapters.find((entry) => entry.slug === slug) : chapters[0];
  if (!chapter) return undefined;
  return { slug: chapter.slug, consent: await api.consent(chapter.slug, location.search) };
}

function previewScopesFromSearch(): ConnectorScope[] {
  const raw = new URLSearchParams(location.search).get('scope') ?? '';
  return normalizeConnectorScopes(raw.split(' ').filter(Boolean)) ?? [...connectorScopes];
}

const titleFor = (scopes: readonly ConnectorScope[]) =>
  scopes.includes('chapter:read') || scopes.includes('tasks:write')
    ? text.connector.chapterTitle
    : text.connector.title;

/** What the app that asks will be able to see and do, matching the exact scopes requested. */
function WhatItAsks({ scopes }: { scopes: readonly ConnectorScope[] }) {
  const hasIdentity = scopes.includes('identity');
  const hasRead = scopes.includes('chapter:read');
  const hasWrite = scopes.includes('tasks:write');
  const seen = [
    ...(hasIdentity
      ? [
          { icon: User, what: text.connector.yourName },
          { icon: Users, what: text.connector.yourChapter },
        ]
      : []),
    ...(hasRead ? [{ icon: BookOpen, what: text.connector.chapterContext }] : []),
  ];

  if (!hasRead && !hasWrite) {
    return (
      <div className="grid gap-12">
        <h2 id="it-will-see" className="text-body-sm text-ink-soft">
          {text.connector.willSee}
        </h2>
        <ul aria-labelledby="it-will-see" className="grid gap-8">
          {seen.map(({ icon, what }) => (
            <li key={what} className="flex items-start gap-8 text-body">
              <span className="mt-4 flex shrink-0">
                <Icon icon={icon} />
              </span>
              <span>{what}</span>
            </li>
          ))}
        </ul>
        <p className="text-body">{text.connector.nothingElse}</p>
      </div>
    );
  }

  return (
    <div className="grid gap-16 short:gap-12">
      {seen.length > 0 && (
        <div className="grid gap-8">
          <h2 id="it-will-see" className="text-body-sm text-ink-soft">
            {text.connector.willSee}
          </h2>
          <ul aria-labelledby="it-will-see" className="grid gap-8">
            {seen.map(({ icon, what }) => (
              <li key={what} className="flex items-start gap-8 text-body">
                <span className="mt-4 flex shrink-0">
                  <Icon icon={icon} />
                </span>
                <span>{what}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {hasWrite ? (
        <div className="grid gap-8">
          <h2 id="it-will-do" className="text-body-sm text-ink-soft">
            {text.connector.willDo}
          </h2>
          <ul aria-labelledby="it-will-do" className="grid gap-8">
            <li className="flex items-start gap-8 text-body">
              <span className="mt-4 flex shrink-0">
                <Icon icon={CheckSquare} />
              </span>
              <span>{text.connector.taskActions}</span>
            </li>
          </ul>
        </div>
      ) : (
        <p className="text-body">{text.connector.readOnlyNote}</p>
      )}
      <p className="text-body-sm text-ink-soft text-pretty">{text.connector.neverSee}</p>
    </div>
  );
}

/** The screen while it is not yet known what is asked, or while the browser is on its way on: its own layout, with a bar for each line. */
function Waiting() {
  const scopes = previewScopesFromSearch();
  return (
    <Centred busy tall>
      <div aria-hidden className="grid grid-cols-1 gap-24 short:gap-16">
        <div className="grid grid-cols-1 gap-8">
          {/* It stands for the heading and is none, so it is told itself to break as a heading does. */}
          <p className="text-title text-balance sm:text-title-lg">
            <Bar>{titleFor(scopes)}</Bar>
          </p>
          <p className="min-h-two-lines rounded-field bg-line text-body" />
        </div>
        <div className="invisible">
          <WhatItAsks scopes={scopes} />
        </div>
        {/* The room of the sentence for Claude. The sentence for an app on the device takes the
            same lines at a desk's width, where such an app runs, and one more at a few widths of a phone. */}
        <p className="text-body text-pretty">
          <Bar>{text.connector.sentTo.claude}</Bar>
        </p>
        <div className="grid gap-8">
          <div className="h-control rounded-control bg-line" />
          <div className="h-control rounded-control bg-line" />
        </div>
      </div>
    </Centred>
  );
}

/**
 * Where an app such as Claude sends a person to approve its access (`/authorize`). It says that
 * an app asks, as whom the person would answer, what the app will be able to see and do, and
 * where its access is sent; and it takes the answer. Nothing is approved before the person
 * presses Allow.
 *
 * It says only what is checked. What the app calls itself is not: anybody can register a name,
 * so the screen shows none and is told none (docs/DESIGN.md, section 5).
 */
export function ConsentScreen() {
  const [chapter, choose] = useState<string>();
  return <ChapterConsent key={chapter ?? ''} slug={chapter} choose={choose} />;
}

function ChapterConsent({
  slug,
  choose,
}: {
  slug: string | undefined;
  choose: (slug: string) => void;
}) {
  const asked = useAnswer(() => requestToConnect(slug));
  const [answering, setAnswering] = useState<'allow' | 'refuse'>();
  const [spent, setSpent] = useState(false);
  // An answer was given and this screen was taken away for it: the button the keyboard was on is
  // gone, and the screen that follows is given the keyboard.
  const [answered, setAnswered] = useState(false);
  const showToast = useToast();
  const loaded = asked.state === 'ready' ? asked.data : undefined;
  const request = loaded?.consent ? loaded : undefined;
  const signedOut =
    (asked.state === 'ready' && !loaded) ||
    (asked.state === 'refused' && asked.refusal === 'signed-out');
  // A request that cannot be shown, and whose app must be told so: the browser is sent on to it.
  const sentOn =
    request && 'continueAt' in request.consent ? request.consent.continueAt : undefined;
  useEffect(() => {
    if (sentOn) location.replace(sentOn);
  }, [sentOn]);
  // Back from signing in, or never away: the request is in the address, and is kept nowhere else,
  // whatever became of it. Kept on, a request that cannot be used would be the way in for good.
  const settled = asked.state !== 'loading' && !signedOut;
  useEffect(() => {
    if (settled) forgetRequest();
  }, [settled]);

  if (asked.state === 'loading' || sentOn) return <Waiting />;
  if (loaded?.chapters)
    return (
      <Centred>
        <div className="grid grid-cols-1 gap-16">
          <h1 className="text-title">{text.connector.chooseChapter}</h1>
          {loaded.chapters.map((chapter) => (
            <Button
              key={chapter.slug}
              wrapLabel
              variant="secondary"
              onClick={() => {
                choose(chapter.slug);
              }}
            >
              {chapter.name}
            </Button>
          ))}
        </div>
      </Centred>
    );
  if (signedOut) {
    const signIn = () => {
      keepRequest();
      location.assign('/');
    };
    return (
      <Centred>
        <Notice
          title={text.connector.signInFirst}
          action={<Button onClick={signIn}>{text.connector.signIn}</Button>}
          takesKeyboard={answered}
        >
          <p className="text-body-sm text-ink-soft">{text.connector.comeBack}</p>
        </Notice>
      </Centred>
    );
  }
  if (asked.state === 'refused' && asked.refusal === 'failed') {
    return <CouldNotLoad retry={asked.retry} />;
  }
  if (!request || !('handle' in request.consent) || spent) {
    // Nothing can be answered here. The one way onward is the member's own chapter, which the
    // way in leads a signed-in person to.
    const toChapter = () => {
      location.assign('/');
    };
    return (
      <Centred>
        <Notice
          title={text.connector.unusable}
          action={<Button onClick={toChapter}>{text.home.toYourChapter}</Button>}
          takesKeyboard={answered}
        >
          <p className="text-body-sm text-ink-soft">{text.connector.startAgain}</p>
        </Notice>
      </Centred>
    );
  }

  const { client, member, chapter, scopes, handle } = request.consent;
  const answer = (allow: boolean) => {
    if (answering) return;
    setAnswering(allow ? 'allow' : 'refuse');
    api.answerConsent(request.slug, { handle, allow }).then(
      // Replaced, not added: the Back button must not lead to a screen whose answer is given.
      ({ continueAt }) => {
        location.replace(continueAt);
      },
      (error: unknown) => {
        setAnswering(undefined);
        const refusal = refusalOf(error);
        if (refusal !== 'unusable' && refusal !== 'signed-out') {
          showToast({ message: text.connector.notSent });
          return;
        }
        setAnswered(true);
        // Open too long, or answered already in another window: this screen has nothing left to ask.
        if (refusal === 'unusable') setSpent(true);
        // Signed out since the screen was opened: it asks again, and says so.
        else asked.retry();
      },
    );
  };
  return (
    <Centred tall>
      {/* One column as wide as the card and no wider, so that a name or an address of any
          length breaks inside it. In a short window the space between the parts gives way, never
          the type or the buttons: both answers stay on screen for the longest name a profile takes. */}
      <div className="grid grid-cols-1 gap-24 short:gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h1 className="text-title sm:text-title-lg">{titleFor(scopes)}</h1>
          {/* A name, or an address before there is one, of any length breaks inside the card. */}
          <p className="min-h-two-lines text-body break-words">
            {text.home.signedInAs(member.name, text.role[member.role], chapter.name)}
          </p>
        </div>
        <WhatItAsks scopes={scopes} />
        {/* What is known of the app, and what to hold the answer to: at the size of the screen's
            other sentences, and never in the softer grey. */}
        <p className="text-body text-pretty text-ink">{text.connector.sentTo[client.sendsTo]}</p>
        <div className="grid gap-8">
          {/* One answer at a time: while one is on its way, the other is switched off. */}
          <Button
            loading={answering === 'allow'}
            disabled={answering === 'refuse'}
            onClick={() => {
              answer(true);
            }}
          >
            {text.connector.allow}
          </Button>
          <Button
            variant="secondary"
            loading={answering === 'refuse'}
            disabled={answering === 'allow'}
            onClick={() => {
              answer(false);
            }}
          >
            {text.connector.refuse}
          </Button>
        </div>
      </div>
    </Centred>
  );
}
