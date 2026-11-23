import type { MemberChange, Person, Team } from '@nucleate/shared';
import { useCallback, useRef, useState } from 'react';
import { api, refusalOf, useAnswer, wasAnswered } from '../api';
import { text } from '../text';
import { useToast } from '../ui/toast';

const words = text.people;

/** A chapter's people as a screen shows them, with the teams each is on. */
interface Loaded {
  people: Person[];
  teams: Team[];
}

/** What a change looks like on the list before the server has answered. */
const shownAs =
  (id: string, change: MemberChange) =>
  (people: Person[]): Person[] =>
    'status' in change && change.status === 'removed'
      ? people.filter((one) => one.id !== id)
      : people.map((one) => (one.id === id ? { ...one, ...change } : one));

/** Why a change was not made, in the words a lead is told. */
function whyNot(error: unknown): string {
  if (!wasAnswered(error)) return words.noAnswer;
  const refusal = refusalOf(error);
  if (refusal === 'not-found') return words.gone;
  if (refusal === 'not-allowed') return words.notALead;
  return words.notChanged;
}

/**
 * A chapter's people and their teams as the People page shows them, and the one way a lead changes
 * a member there. A change shows at once, over the list as the server last answered it, and the
 * server's answer then takes its place. A change the server refuses, or that has no answer, leaves
 * the list with a toast that says why, and the list is asked for anew: somebody else may have
 * changed it, and a change without an answer may have been made.
 */
export function usePeople(chapter: string) {
  const question = useCallback(async (): Promise<Loaded> => {
    const [people, teams] = await Promise.all([api.people(chapter), api.teams(chapter)]);
    return { people, teams: teams.teams };
  }, [chapter]);
  const loaded = useAnswer(question);
  const [answered, setAnswered] = useState<Loaded>();
  const [underWay, setUnderWay] = useState<{ id: number; shown: (now: Person[]) => Person[] }[]>(
    [],
  );
  const showToast = useToast();
  // Who was resumed since the list was last kept: the teams hid them while paused, and say where
  // they stand again only in the next list.
  const [resumed, setResumed] = useState<string[]>([]);
  // Every question, a list or a change, is numbered as it is sent. A list is kept only if nothing
  // sent after it has been kept already, a list or a change: it would take a newer change back. A
  // change is kept unless a list sent after it has been kept, which holds it already; another
  // change's answer never drops it, since each changes one member.
  const [sent, listKept, changeKept, changes] = [useRef(0), useRef(0), useRef(0), useRef(0)];
  const send = () => {
    sent.current += 1;
    return sent.current;
  };
  const isNewestList = (number: number) => {
    if (number <= listKept.current || number <= changeKept.current) return false;
    listKept.current = number;
    return true;
  };
  const isNewerThanTheList = (number: number) => {
    if (number <= listKept.current) return false;
    changeKept.current = Math.max(changeKept.current, number);
    return true;
  };
  const base = answered ?? (loaded.state === 'ready' ? loaded.data : undefined);
  const latest = useRef(base);
  latest.current = base;
  const people = base && underWay.reduce((now, { shown }) => shown(now), base.people);

  const reload = useCallback(() => {
    const number = send();
    question().then(
      (answer) => {
        if (!isNewestList(number)) return;
        setAnswered(answer);
        setResumed([]);
      },
      () => undefined,
    );
  }, [question]);

  /** Shows `asked` at once and asks the server for it; answers whether it was made. */
  const change = async (person: Person, asked: MemberChange, done: string) => {
    changes.current += 1;
    const id = changes.current;
    const shown = shownAs(person.id, asked);
    setUnderWay((now) => [...now, { id, shown }]);
    const number = send();
    const made = await api.changeMember(chapter, person.id, asked).then(
      (answer) => {
        if ('refused' in answer) {
          showToast({ message: words.lastLead });
          return false;
        }
        // The member as the server answered: the change no longer needs to be shown over it.
        const kept = (list: Person[]) =>
          answer.status === 'removed'
            ? list.filter((one) => one.id !== answer.id)
            : list.map((one) => (one.id === answer.id ? answer : one));
        // A list asked for after this change and answered already holds it. Two answers in one
        // moment each change the list as the other left it.
        if (isNewerThanTheList(number)) {
          setAnswered((before) => {
            const now = before ?? latest.current;
            return now && { ...now, people: kept(now.people) };
          });
          if ('status' in asked && asked.status === 'active') {
            setResumed((before) => [...before, answer.id]);
          }
        }
        showToast({ message: done });
        return true;
      },
      (error: unknown) => {
        showToast({ message: whyNot(error) });
        return false;
      },
    );
    setUnderWay((now) => now.filter((one) => one.id !== id));
    // A refusal or no answer: somebody else may have changed the list. A resume: the member is on
    // their teams again, which the teams did not show while they were paused.
    const resumed = 'status' in asked && asked.status === 'active';
    if (!made || resumed) reload();
    return made;
  };
  // `answered` is the list as the server last said it, without the changes still under way: what
  // decides who the member is, which a change shown at once must not.
  // `teamsKnown` says whether the teams as last answered say where a member stands: not for one
  // resumed since, until the next list.
  const teamsKnown = (id: string) => !resumed.includes(id);
  return { loaded, people, answered: base?.people, teams: base?.teams, teamsKnown, change, reload };
}
