// Wording for a member's own progress on their profile (story 8.3), a section of the product
// catalogue that its card imports itself, so that it loads with the profile and never with the
// shell. A figure of XP is said by `text.xp`.
import { streakSessionMinutes, tasksForMilestone } from '@nucleate/shared/progress';

/** What counts for a week of a streak, said once for the two sentences that name it. */
const whatCounts = `A task or a ${streakSessionMinutes}-minute session this week`;

export const progressWords = {
  title: 'Your progress',
  onlyYou: 'Only you see your level, streak and milestones.',
  level: 'Level',
  // The bar from the level's start to the next's, named for a screen reader.
  toward: (level: number) => `Towards level ${level}`,
  // The XP of the way that is left, said by `text.xp`.
  toNext: (xp: string, level: number) => `${xp} XP to level ${level}.`,
  top: 'You reached the top level.',
  // The streak's part, named for a screen reader; its label says the weeks.
  streakName: 'Streak',
  streak: (weeks: number) => (weeks === 1 ? 'Week in a row' : 'Weeks in a row'),
  // A missed week sets the streak to nought and nothing more is said of it (docs/DESIGN.md).
  counts: 'This week counts.',
  keepsIt: `${whatCounts} keeps it going.`,
  startsIt: `${whatCounts} starts one.`,
  milestones: 'Milestones',
  named: {
    'first-task': 'First task finished',
    'first-event': 'First event crewed',
    onboarding: 'Onboarding finished',
    'ten-tasks': 'Ten tasks finished',
    'first-playbook': 'First playbook written',
  },
  earned: 'Earned',
  notYet: 'Not yet',
  tasksSoFar: (tasks: number) => `${tasks} of ${tasksForMilestone}`,
  failed: 'Your progress could not be loaded.',
};
