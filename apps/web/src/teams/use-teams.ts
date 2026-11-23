import type { Team, TeamRefused, Teams } from '@nucleate/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, useAnswer } from '../api';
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
export function useTeams(chapter: string) {
  const loaded = useAnswer(() => api.teams(chapter));
  const [answered, setAnswered] = useState<Teams>();
  const [underWay, setUnderWay] = useState<{ id: number; shown: Shown }[]>([]);
  const changes = useRef(0);
  // Every question is numbered as it is sent. An answer is kept only if no question sent after it
  // has been answered already: an older answer that comes back last never replaces a newer one.
  const [sent, kept] = [useRef(0), useRef(0)];
  const showToast = useToast();
  const base = answered ?? (loaded.state === 'ready' ? loaded.data : undefined);
  const teams = base && underWay.reduce((now, { shown }) => shown(now), base);

  const numbered = useCallback(<Answer extends Teams | TeamRefused>(question: Promise<Answer>) => {
    sent.current += 1;
    const number = sent.current;
    return question.then((answer) => {
      if (!('refused' in answer) && number > kept.current) {
        kept.current = number;
        setAnswered(answer);
      }
      return answer;
    });
  }, []);
  const reload = useCallback(() => {
    numbered(api.teams(chapter)).catch(() => undefined);
  }, [chapter, numbered]);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') reload();
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [reload]);

  /** Shows `shown` at once and asks the server for it, and says `done` when it is made. */
  const change = (shown: Shown, asked: Promise<Teams | TeamRefused>, done: string) => {
    changes.current += 1;
    const id = changes.current;
    setUnderWay((now) => [...now, { id, shown }]);
    const failed = (message: string) => {
      showToast({ message });
      reload();
    };
    numbered(asked)
      .then(
        (answer) => {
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
  return { loaded, teams, change, numbered, reload };
}
