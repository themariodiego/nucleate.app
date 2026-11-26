import type { TaskSize } from '@nucleate/shared';

/**
 * What every chapter starts with (story 2.2): a welcome playbook, the onboarding checklist of
 * story 5.3, and three tasks marked as examples. It is the chapter's own from the first moment:
 * its leads change or remove any of it. The three tasks are on the board from the start
 * (story 3.1), each as a clear task is written: why it matters, and what done looks like.
 */
export const startingContent = {
  playbook: {
    title: 'Welcome to your chapter workspace',
    body:
      'This is where your chapter’s team works: clear tasks, a feed of finished work, playbooks ' +
      'like this one, events and focus sessions. Start with the onboarding checklist. The three ' +
      'example tasks show what a clear task looks like: change them or remove them.',
  },
  onboardingSteps: [
    'Complete your profile',
    'Read the welcome playbook',
    'Join a team',
    'Claim a first task',
    'Connect Claude',
  ],
  exampleTasks: [
    {
      title: 'Write a welcome post for new members',
      why: 'New members decide in their first week whether they come back. A warm post tells them where to start.',
      done: 'A post of about 150 words is written and shared where new members see it: what the chapter does, what happens this month and whom to ask.',
      size: 'small',
    },
    {
      title: 'Plan the first chapter meetup',
      why: 'Meeting in person is what turns a list of names into a team.',
      done: 'A date, a place and a short agenda are agreed and sent to every member, and somebody is named to welcome people at the door.',
      size: 'large',
    },
    {
      title: 'List three partners to contact',
      why: 'Partners bring speakers, rooms and funding. A short list makes the first conversation easy to start.',
      done: 'Three organisations are listed, each with a contact person, why it fits the chapter and who will write to it.',
      size: 'medium',
    },
  ] satisfies { title: string; why: string; done: string; size: TaskSize }[],
};

/** The rows a chapter starts with. Their ids are random, but for the demo chapters', which keep theirs through every reset. */
export function startingRows(
  createdAt: Date,
  idOf: (kind: string, at: number) => string = () => crypto.randomUUID(),
) {
  const { playbook, onboardingSteps, exampleTasks } = startingContent;
  return {
    playbooks: [{ id: idOf('playbook', 0), ...playbook, createdAt }],
    onboardingSteps: onboardingSteps.map((title, position) => ({
      id: idOf('step', position),
      position,
      title,
      createdAt,
    })),
    tasks: exampleTasks.map((task, at) => ({
      id: idOf('task', at),
      ...task,
      example: true,
      // Published by nobody: whoever reviews an example is found as for any task with no publisher.
      state: 'open' as const,
      createdAt,
    })),
  };
}
