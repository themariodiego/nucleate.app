import { focusXp, xpCorrectionLimits } from '@nucleate/shared/xp-history';

const most = xpCorrectionLimits.most;

/**
 * Words for a member's XP history and a lead's correction (story 8.1), imported directly by the
 * lazy XP screens so they stay out of the initial shell bundle. An entry's own sentence is the
 * feed's (`text.feed.earned`), since Home says it too.
 */
export const xpWords = {
  // The page's title is the words of the link that leads to it (`text.feed.history`).
  list: 'Your XP, newest first',
  back: 'Back to Home',
  // The rule a reader cannot tell from an entry: why two sessions of one length earn differently.
  rules: `Finished, reviewed work earns the most. Focus time earns 1 XP for every ${focusXp.everyMinutes} minutes, up to ${focusXp.mostADay} XP a day.`,
  none: 'XP you earn will appear here, each with what earned it.',
  failed: 'Your XP history could not be loaded.',
  older: 'Older entries',
  olderFailed: 'Older entries could not be loaded.',
  // A lead's correction of another member's XP.
  correct: {
    title: 'Correct XP',
    whose: (name: string) =>
      `For ${name}. They will see the correction, your name and your reason in their XP history.`,
    direction: 'What to do',
    adds: 'Add XP',
    takes: 'Take away XP',
    amount: 'How much XP',
    amountHint: `A whole number from 1 to ${most}.`,
    amountWrong: `Enter a whole number from 1 to ${most}.`,
    reason: 'Reason',
    reasonHint: 'A few words on why, which they will read.',
    reasonMissing: 'Say why, in one line.',
    save: 'Save correction',
    cancel: 'Cancel',
    // Toasts, about thirty letters at most (docs/DESIGN.md, Toast): the page said whose XP.
    saved: (xp: number) => (xp > 0 ? `${xp} XP added.` : `${-xp} XP taken away.`),
    notSaved: 'Not saved. Try again.',
    // No answer came: the server may have saved it. Sent again, it is still one correction.
    noAnswer: 'No answer. Save again.',
    // Saved again after no answer, with other words: the one first sent stands, and no second.
    alreadySaved: 'Already saved, as first sent.',
    failed: 'This page could not be loaded.',
    own: 'You cannot correct your own XP',
    ownSays: 'Another lead of your chapter can.',
  },
};
