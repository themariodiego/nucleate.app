import type { Team, TeamRefused, Teams } from '@nucleate/shared';
import { useCallback, useRef, useState } from 'react';
import { useMemberRows } from '../use-member-rows';
import { api, memberChanged, wasAnswered } from '../api';
import { text } from '../text';
import { useVisitToast } from '../ui/toast';

const words = text.teams;

/** A change as the screen shows it before the server has answered. */
type Shown = (teams: Teams) => Teams;
export type TeamWriteResult = { answer: Teams | TeamRefused } | { error: unknown };
interface ActionScope {
  key: string;
  eligible: (fresh: Teams, mayHaveChanged: boolean) => boolean;
}

/** Changes one team of the answer, and leaves the rest as they are. */
export const onTeam =
  (id: string, edit: (team: Team) => Team): Shown =>
  (teams) => ({ ...teams, teams: teams.teams.map((team) => (team.id === id ? edit(team) : team)) });

/**
 * A chapter's teams as a screen shows them, and the one way it changes them. A change shows at
 * once, over the teams as the server last answered them; each answer of the server takes the place
 * of what was shown. A change the server refuses, or that has no answer, leaves the screen with a
 * toast that says so, and the teams are asked for anew, because somebody else may have changed
 * them. They are asked for anew too when the member comes back to the window, so that what was
 * answered meanwhile, such as their request to join, is shown.
 */
export function useTeams(chapter: string, member: string, beforeCover?: () => void) {
  const loaded = useMemberRows(chapter, member, api.teams, true, beforeCover);
  const { guard } = loaded;
  const [underWay, setUnderWay] = useState<{ id: number; shown: Shown; current: () => boolean }[]>(
    [],
  );
  const changes = useRef(0);
  const pending = useRef(new Map<string, number>());
  // Every question is numbered as it is sent. An answer is kept only if no question sent after it
  // has been answered already: an older answer that comes back last never replaces a newer one.
  const [sent, kept] = [useRef(0), useRef(0)];
  const showToast = useVisitToast(loaded.state === 'ready' ? guard.currentVisit() : undefined);
  const tell = (message: string) => showToast({ message }, guard.currentVisit());
  const base = loaded.state === 'ready' ? loaded.data : undefined;
  const teams =
    base &&
    underWay.filter((entry) => entry.current()).reduce((now, { shown }) => shown(now), base);

  const reload = useCallback(() => {
    const ticket = guard.ticket();
    if (!ticket) return;
    const number = ++sent.current;
    void api.teams(chapter, member).then(
      (answer) => {
        if (number <= kept.current || !ticket.current()) return;
        kept.current = number;
        ticket.update({ data: answer, memberId: member });
      },
      (error: unknown) => {
        ticket.report(error);
      },
    );
  }, [chapter, member, guard]);

  // Only the issuing visit can install its write response. When a commit crosses a
  // foreground read, reconcile through a post-commit read for the original member.
  const write = async (
    request: () => Promise<Teams | TeamRefused>,
    scope: ActionScope,
    receive: (result: TeamWriteResult) => void,
  ) => {
    const ticket = guard.ticket();
    if (!ticket) return;
    const number = ++sent.current;
    const action = ++changes.current;
    pending.current.set(scope.key, action);
    let result: TeamWriteResult;
    try {
      result = { answer: await request() };
    } catch (error) {
      ticket.report(error);
      result = { error };
    }
    await ticket.resume((sameVisit, fresh) => {
      const answer = 'answer' in result ? result.answer : undefined;
      const confirmed = answer !== undefined && !('refused' in answer);
      if (sameVisit && confirmed && number > kept.current) {
        kept.current = number;
        ticket.update({ data: answer, memberId: member });
      }
      if ('error' in result && memberChanged(result.error)) return;
      const mayHaveChanged = confirmed || ('error' in result && !wasAnswered(result.error));
      if (
        pending.current.get(scope.key) === action &&
        (sameVisit || scope.eligible(fresh, mayHaveChanged))
      )
        receive(result);
    }, true);
    if (pending.current.get(scope.key) === action) pending.current.delete(scope.key);
  };

  const change = (
    shown: Shown,
    request: () => Promise<Teams | TeamRefused>,
    done: string,
    scope: ActionScope,
  ) => {
    const ticket = guard.ticket();
    if (!ticket) return;
    const id = changes.current + 1;
    setUnderWay((now) => [...now, { id, shown, current: ticket.current }]);
    void write(request, scope, (result) => {
      if ('error' in result) {
        tell(wasAnswered(result.error) ? words.notChanged : words.noAnswer);
      } else if ('refused' in result.answer) {
        tell(result.answer.refused === 'answered' ? words.answered : words.changedMeanwhile);
      } else {
        tell(done);
        return;
      }
      if (ticket.current()) reload();
    }).finally(() => {
      setUnderWay((now) => now.filter((one) => one.id !== id));
    });
  };
  return { loaded, teams, change, write, reload, tell };
}
