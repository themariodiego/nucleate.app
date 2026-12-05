import type { Team, TeamRefused, Teams } from '@nucleate/shared';
import { useCallback, useRef, useState } from 'react';
import { useMemberRows } from '../use-member-rows';
import { api } from '../api';
import { text } from '../text';
import { useToast } from '../ui/toast';

const words = text.teams;

/** A change as the screen shows it before the server has answered. */
type Shown = (teams: Teams) => Teams;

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
  // Every question is numbered as it is sent. An answer is kept only if no question sent after it
  // has been answered already: an older answer that comes back last never replaces a newer one.
  const [sent, kept] = [useRef(0), useRef(0)];
  const showToast = useToast();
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
  const write = async (request: () => Promise<Teams | TeamRefused>) => {
    const ticket = guard.ticket();
    if (!ticket) return;
    const number = ++sent.current;
    try {
      const answer = await request();
      const delivered = await ticket.resume((sameVisit) => {
        if (sameVisit && !('refused' in answer) && number > kept.current) {
          kept.current = number;
          ticket.update({ data: answer, memberId: member });
        }
      }, true);
      if (delivered) return answer;
    } catch (error) {
      ticket.report(error);
      if (ticket.current()) throw error;
      await ticket.resume(() => undefined, true);
    }
  };

  const change = (shown: Shown, request: () => Promise<Teams | TeamRefused>, done: string) => {
    const ticket = guard.ticket();
    if (!ticket) return;
    changes.current += 1;
    const id = changes.current;
    setUnderWay((now) => [...now, { id, shown, current: ticket.current }]);
    const failed = (message: string) => {
      showToast({ message });
      reload();
    };
    write(request)
      .then(
        (answer) => {
          if (!answer) return;
          if ('refused' in answer) {
            // Somebody answered the request a moment ago, or the team changed under the change.
            failed(answer.refused === 'answered' ? words.answered : words.changedMeanwhile);
            return;
          }
          showToast({ message: done });
        },
        () => {
          failed(words.notChanged);
        },
      )
      .finally(() => {
        setUnderWay((now) => now.filter((one) => one.id !== id));
      });
  };
  return { loaded, teams, change, write, reload };
}
