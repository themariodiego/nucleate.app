import type { Tasks } from '@nucleate/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { requiresAccessCheck } from '../api';
import { sessionChannel } from '../session-change';
import { readTasks } from '../tasks/task-data';

type PaletteTaskData = Pick<Tasks, 'tasks' | 'teams'>;
export type PaletteTaskStatus = 'loading' | 'ready' | 'error';

const emptyTaskData: PaletteTaskData = { tasks: [], teams: [] };

/**
 * Loads chapter tasks for the open command palette bound to `(chapter, memberId)`.
 * Immediately aborts and clears cached task data on chapter/member changes, tab cover
 * (`blur`, `visibilitychange`, `pagehide`), or cross-tab `sessionChannel()` messages.
 */
export function usePaletteTasks({
  chapter,
  memberId,
  onCover,
  onRevoked,
}: {
  chapter: string;
  memberId: string;
  onCover: () => void;
  onRevoked: () => void;
}) {
  const abortRef = useRef<AbortController | null>(null);
  const [taskData, setTaskData] = useState<PaletteTaskData>(emptyTaskData);
  const [taskStatus, setTaskStatus] = useState<PaletteTaskStatus>('loading');
  const [attempt, setAttempt] = useState(0);

  useLayoutEffect(() => {
    setTaskData(emptyTaskData);
    setTaskStatus('loading');
  }, [chapter, memberId]);

  useLayoutEffect(() => {
    const cover = () => {
      abortRef.current?.abort();
      flushSync(() => {
        setTaskData(emptyTaskData);
        setTaskStatus('loading');
        onCover();
      });
    };
    const onVisibility = () => {
      if (document.hidden) cover();
    };
    const changes = sessionChannel();
    changes?.addEventListener('message', cover);
    window.addEventListener('blur', cover);
    window.addEventListener('pagehide', cover);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      changes?.close();
      window.removeEventListener('blur', cover);
      window.removeEventListener('pagehide', cover);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [onCover]);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    void readTasks(chapter, memberId, controller.signal)
      .then((parsed) => {
        if (controller.signal.aborted) return;
        setTaskData({ tasks: parsed.tasks, teams: parsed.teams });
        setTaskStatus('ready');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (requiresAccessCheck(error)) {
          setTaskData(emptyTaskData);
          onRevoked();
          return;
        }
        setTaskStatus('error');
      });
    return () => {
      controller.abort();
      if (abortRef.current === controller) abortRef.current = null;
    };
  }, [chapter, memberId, onRevoked, attempt]);

  const retry = useCallback(() => {
    setTaskStatus('loading');
    setAttempt((count) => count + 1);
  }, []);

  return { taskData, taskStatus, retry };
}
