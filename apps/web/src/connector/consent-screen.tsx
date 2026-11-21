import { User, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, refusalOf, useAnswer } from '../api';
import { Bar, CouldNotLoad, Notice } from '../home-screen';
import { text } from '../text';
import { Button } from '../ui/button';
import { Centred } from '../ui/centred';
import { Icon } from '../ui/icon';
import { Tag } from '../ui/tag';
import { useToast } from '../ui/toast';
import { forgetRequest, keepRequest } from './pending';

/**
 * What the request in the address asks, of the signed-in person in their chapter. The chapter is
 * the first of theirs, as on the way in (app.tsx): nobody is in two before invitations exist
 * (Epic 2), and the story that makes it possible gives this screen a choice.
 */
async function requestToConnect() {
  const { chapters } = await api.session();
  const [chapter] = chapters;
  // In no chapter: nobody can be that yet either. The screen then asks them to sign in.
  if (!chapter) return undefined;
  return { slug: chapter.slug, consent: await api.consent(chapter.slug, location.search) };
}

/** What the app that asks will be able to see, line by line: the same lines while they load. */
function WhatItSees() {
  const seen = [
    { icon: User, what: text.connector.yourName },
    { icon: Users, what: text.connector.yourChapter },
  ];
  return (
    <div className="grid gap-12">
      <h2 id="it-will-see" className="text-body-sm text-ink-soft">
        {text.connector.willSee}
      </h2>
      <ul aria-labelledby="it-will-see" className="grid gap-8">
        {seen.map(({ icon, what }) => (
          <li key={what} className="flex items-center gap-8 text-body">
            <Icon icon={icon} />
            {what}
          </li>
        ))}
      </ul>
      <p className="text-body">{text.connector.nothingElse}</p>
    </div>
  );
}

/**
 * The name the app that asks gives itself. Nobody has checked it, so it is shown as the app's own
 * claim and never as words of the screen's: after the screen's words, alone in a tag, whose edges
 * no character of a name can draw. Nothing of the screen follows the tag on its line, and no
 * quotation mark or full stop marks where the name ends: a name could imitate either. The tag
 * cuts a name that is too long for it. The name arrives cleaned (`consentSchema` in
 * packages/shared). An app that gives none is said to give none, in words that take the same room.
 */
function ItsOwnName({ name }: { name: string | undefined }) {
  if (name === undefined)
    return <p className="py-4 text-body-sm text-ink-soft">{text.connector.noName}</p>;
  return (
    // No wider than the card, however long the name: a line that is not broken would widen it.
    <p className="flex min-w-0 items-baseline gap-4 text-body-sm text-ink-soft">
      {/* The space is of the sentence, for whoever hears the line read out. */}
      <span className="shrink-0 whitespace-pre">{text.connector.callsItself} </span>
      <Tag>{name}</Tag>
    </p>
  );
}

/** The screen while it is not yet known what is asked, or while the browser is on its way on: its own layout, with a bar for each line. */
function Waiting() {
  return (
    <Centred busy tall>
      <div aria-hidden className="grid gap-24">
        <div className="grid gap-8">
          <p className="text-title text-balance sm:text-title-lg">
            <Bar>{text.connector.title}</Bar>
          </p>
          <p className="min-h-two-lines rounded-field bg-line text-body" />
        </div>
        <div className="invisible">
          <WhatItSees />
        </div>
        <div className="grid gap-8">
          {/* As high as the tag a name stands in. */}
          <p className="rounded-field bg-line py-4 text-body-sm">
            <span className="invisible">{text.connector.noName}</span>
          </p>
          {/* The room of the sentence for Claude. The sentence for an app on the device takes the
              same lines at a desk's width, where such an app runs, and one more at a few widths of a phone. */}
          <p className="text-body-sm text-pretty">
            <Bar>{text.connector.sentTo.claude}</Bar>
          </p>
        </div>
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
 * an app asks, as whom the person would answer, what the app will be able to see and do, what it
 * calls itself and where its access is sent; and it takes the answer. Nothing is approved before
 * the person presses Allow.
 */
export function ConsentScreen() {
  const asked = useAnswer(requestToConnect);
  const [answering, setAnswering] = useState<'allow' | 'refuse'>();
  const [spent, setSpent] = useState(false);
  // An answer was given and this screen was taken away for it: the button the keyboard was on is
  // gone, and the screen that follows is given the keyboard.
  const [answered, setAnswered] = useState(false);
  const showToast = useToast();
  const request = asked.state === 'ready' ? asked.data : undefined;
  const signedOut =
    (asked.state === 'ready' && !request) ||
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

  const { client, member, chapter, handle } = request.consent;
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
      <div className="grid gap-24">
        <div className="grid gap-8">
          <h1 className="text-title text-balance sm:text-title-lg">{text.connector.title}</h1>
          <p className="min-h-two-lines text-body">
            {text.home.signedInAs(member.name, text.role[member.role], chapter.name)}
          </p>
        </div>
        <WhatItSees />
        {/* What the app says of itself, and under it what is known of it: where its access goes. */}
        <div className="grid gap-8">
          <ItsOwnName name={client.name} />
          {/* What is known of it, and what to hold the answer to: never in the softer grey. */}
          <p className="text-body-sm text-pretty text-ink">
            {text.connector.sentTo[client.sendsTo]}
          </p>
        </div>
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
