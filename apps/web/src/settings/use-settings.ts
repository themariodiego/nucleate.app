import type { ChapterSettings, SettingsChange, SettingsRefused } from '@nucleate/shared';
import { useContext, useRef, useState } from 'react';
import { api, refusalOf, useAnswer, wasAnswered } from '../api';
import { KeepChapter } from '../shell/chapter';
import { text } from '../text';
import { giveKeyboardTo } from '../ui/keyboard';
import { useToast } from '../ui/toast';

const words = text.settings;

/**
 * A chapter's settings with their history as the Settings page shows them, and the one way a lead
 * changes them. Every answer is the server's whole: the settings as they are for everybody, with
 * what another lead changed meanwhile, and the history. A change is not shown before it is
 * answered, because a name or a number can be refused: the form's button waits, so one change is
 * under way at a time.
 *
 * Every question is numbered as it is sent, and an answer is kept only if no question sent after
 * it has been kept already: the settings asked for anew after a save with no answer never replace
 * what a later save answered. A kept answer's name and accent go to the chapter's shell, which
 * draws every screen with them.
 */
export function useSettings(chapter: string) {
  const loaded = useAnswer(() => api.settings(chapter));
  const [answered, setAnswered] = useState<ChapterSettings>();
  // The server refused a change as not this member's to make: they are a lead no longer.
  const [refused, setRefused] = useState(false);
  const [sent, keptAt] = [useRef(0), useRef(0)];
  const keepChapter = useContext(KeepChapter);
  const showToast = useToast();

  const numbered = <Answer extends ChapterSettings | SettingsRefused>(
    question: Promise<Answer>,
  ) => {
    sent.current += 1;
    const number = sent.current;
    return question.then((answer) => {
      if (!('refused' in answer) && number > keptAt.current) {
        keptAt.current = number;
        setAnswered(answer);
        keepChapter({ name: answer.settings.name, accent: answer.settings.accent });
      }
      return answer;
    });
  };
  /** Asks for the settings anew: what the server keeps, and its history, say what is so. */
  const reload = () => numbered(api.settings(chapter)).then(() => undefined);

  /** Asks the server for a change, says how it went, and answers whether it was made. */
  const change = (asked: SettingsChange): Promise<boolean> =>
    numbered(api.changeSettings(chapter, asked)).then(
      (answer) => {
        if ('refused' in answer) {
          // The order of the three sizes, against what the chapter has now: this page was behind.
          showToast({ message: words.xpRefused });
          reload().catch(() => undefined);
          return false;
        }
        showToast({ message: words.saved });
        return true;
      },
      (error: unknown) => {
        if (refusalOf(error) === 'not-allowed') {
          // The form goes, with the button the keyboard is on: the keyboard goes to the screen.
          setRefused(true);
          giveKeyboardTo(null);
        } else if (wasAnswered(error)) {
          showToast({ message: words.notSaved });
        } else {
          // The server may have made the change: what it keeps, and its history, say whether.
          showToast({ message: words.noAnswer });
          reload().catch(() => undefined);
        }
        return false;
      },
    );

  const kept = answered ?? (loaded.state === 'ready' ? loaded.data : undefined);
  const notALead = refused || (loaded.state === 'refused' && loaded.refusal === 'not-allowed');
  return { loaded, kept, notALead, change };
}
