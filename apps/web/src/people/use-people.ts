import { can, leavesNoLead, type MemberChange, type Person, type Team } from '@nucleate/shared';
import { useCallback, useRef, useState } from 'react';
import { api, memberChanged, refusalOf, requiresAccessCheck, wasAnswered } from '../api';
import { useMemberRows } from '../use-member-rows';
import { peopleWords } from '../text';
import { useVisitToast } from '../ui/toast';

const words = peopleWords;

/** A chapter's people as a screen shows them, with the teams each is on. */
interface Loaded {
  people: Person[];
  teams: Team[];
}

async function readPeople(chapter: string, member: string): Promise<Loaded> {
  const [people, teams] = await Promise.all([
    api.people(chapter, member),
    api.teams(chapter, member),
  ]);
  return { people, teams: teams.teams };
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
export function usePeople(chapter: string, member: string, beforeCover: () => void) {
  const loaded = useMemberRows(chapter, member, readPeople, true, beforeCover);
  const { guard } = loaded;
  const [underWay, setUnderWay] = useState<
    { id: number; current: () => boolean; shown: (now: Person[]) => Person[] }[]
  >([]);
  const showToast = useVisitToast(loaded.state === 'ready' ? guard.currentVisit() : undefined);
  // Who was resumed since the list was last kept: the teams hid them while paused, and say where
  // they stand again only in the next list.
  const [resumed, setResumed] = useState<string[]>([]);
  // Every question, a list or a change, is numbered as it is sent. A list is kept only if nothing
  // sent after it has been kept already, a list or a change: it would take a newer change back. A
  // change is kept unless a list sent after it has been kept, which holds it already; another
  // change's answer never drops it, since each changes one member.
  const [sent, listKept, changeKept, changes] = [useRef(0), useRef(0), useRef(0), useRef(0)];
  const pending = useRef(new Map<string, number>());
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
  const base = loaded.state === 'ready' ? loaded.data : undefined;
  const people =
    base &&
    underWay.filter((entry) => entry.current()).reduce((now, { shown }) => shown(now), base.people);

  const reload = useCallback(() => {
    const ticket = guard.ticket();
    if (!ticket) return;
    const number = send();
    readPeople(chapter, member).then(
      (answer) => {
        if (!ticket.current() || !isNewestList(number)) return;
        ticket.update({ data: answer, memberId: member });
        setResumed([]);
      },
      (error: unknown) => {
        if (ticket.current() && isNewestList(number) && requiresAccessCheck(error))
          guard.deny(error);
      },
    );
  }, [chapter, member, guard]);

  /** Shows `asked` at once and asks the server for it; answers whether it was made. */
  const change = async (person: Person, asked: MemberChange, done: string) => {
    const ticket = guard.ticket();
    if (!ticket) return;
    changes.current += 1;
    const id = changes.current;
    const field = 'role' in asked ? 'role' : 'status';
    const key = `${person.id}:${field}`;
    pending.current.set(key, id);
    const shown = shownAs(person.id, asked);
    setUnderWay((now) => [...now, { id, shown, current: ticket.current }]);
    const number = send();
    const returned = (message: string, mayHaveChanged: boolean) =>
      ticket.resume((_sameVisit, { people: rows }) => {
        const viewer = rows.find((one) => one.id === member);
        if (!viewer || !can(viewer, 'manage-members') || pending.current.get(key) !== id) return;
        const target = rows.find((one) => one.id === person.id);
        // A confirmed or unacknowledged removal can itself account for an absent row.
        if (!target && !(mayHaveChanged && 'status' in asked && asked.status === 'removed')) return;
        if (target && !mayHaveChanged) {
          if (target.id === member && leavesNoLead(rows, target, asked)) return;
          if ('role' in asked ? target.role === asked.role : target.status === asked.status) return;
        }
        showToast({ message }, guard.currentVisit());
      }, true);
    const made = await api.changeMember(chapter, person.id, asked, member).then(
      async (answer) => {
        if (!ticket.current()) {
          // A returning read can precede the commit. Only its successor may restore these rows.
          await returned('refused' in answer ? words.lastLead : done, !('refused' in answer));
          return;
        }
        if ('refused' in answer) {
          showToast({ message: words.lastLead });
          return false;
        }
        if (person.id === member && 'role' in asked) {
          // A self-demotion also changes which other rows the actor may see.
          if (!(await guard.verifyNow())) return;
          showToast({ message: done }, guard.currentVisit());
          return true;
        }
        // The member as the server answered: the change no longer needs to be shown over it.
        const kept = (list: Person[]) =>
          answer.status === 'removed'
            ? list.filter((one) => one.id !== answer.id)
            : list.map((one) => (one.id === answer.id ? answer : one));
        // A list asked for after this change and answered already holds it. Two answers in one
        // moment each change the list as the other left it.
        if (isNewerThanTheList(number)) {
          const now = guard.snapshot();
          if (now.kind === 'ready')
            ticket.update({
              data: { ...now.data, people: kept(now.data.people) },
              memberId: member,
            });
          if ('status' in asked && asked.status === 'active') {
            setResumed((before) => [...before, answer.id]);
          }
        }
        showToast({ message: done });
        return true;
      },
      async (error: unknown) => {
        ticket.report(error);
        if (!ticket.current()) {
          if (!memberChanged(error)) await returned(whyNot(error), !wasAnswered(error));
          else await ticket.resume(() => undefined, true);
          return;
        }
        showToast({ message: whyNot(error) });
        return false;
      },
    );
    if (pending.current.get(key) === id) pending.current.delete(key);
    setUnderWay((now) => now.filter((one) => one.id !== id));
    // A refusal or no answer: somebody else may have changed the list. A resume: the member is on
    // their teams again, which the teams did not show while they were paused.
    const resumed = 'status' in asked && asked.status === 'active';
    if ((!made || resumed) && ticket.current()) reload();
    return made;
  };
  // `answered` is the list as the server last said it, without the changes still under way: what
  // decides who the member is, which a change shown at once must not.
  // `teamsKnown` says whether the teams as last answered say where a member stands: not for one
  // resumed since, until the next list.
  const teamsKnown = (id: string) => !resumed.includes(id);
  return { loaded, people, answered: base?.people, teams: base?.teams, teamsKnown, change, reload };
}
