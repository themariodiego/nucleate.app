/**
 * What every chapter starts with (story 2.2): a welcome playbook, the onboarding checklist of
 * story 5.3, and three tasks marked as examples. It is the chapter's own from the first moment:
 * its leads change or remove any of it.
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
    'Write a welcome post for new members',
    'Plan the first chapter meetup',
    'List three partners to contact',
  ],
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
    tasks: exampleTasks.map((title, at) => ({
      id: idOf('task', at),
      title,
      example: true,
      createdAt,
    })),
  };
}
