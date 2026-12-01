import type { StepKind, TaskSize } from '@nucleate/shared';

/** What a clear task says, as the starting content writes one: its title, why it matters, what done looks like, and a size. */
interface ClearTask {
  title: string;
  why: string;
  done: string;
  size: TaskSize;
}

/**
 * What every chapter starts with (story 2.2): a welcome playbook, the onboarding checklist of
 * story 5.3, three tasks marked as examples, and (story 3.8) three templates for the jobs every
 * chapter has. It is the chapter's own from the first moment: its leads change or remove any of
 * it. The three tasks are on the board from the start (story 3.1), each as a clear task is
 * written: why it matters, and what done looks like. The templates are written the same way, and
 * offered on the form for a new task to whoever may publish, who starts a task from one.
 */
export const startingContent = {
  playbook: {
    title: 'Welcome to your chapter workspace',
    body:
      '## Meet your team\nThis is where your chapter’s team works: clear tasks, a feed of finished work, playbooks ' +
      'like this one, events and focus sessions.\n\n## Take your first step\nStart with the onboarding checklist. The three ' +
      'example tasks show what a clear task looks like: change them or remove them.',
  },
  onboardingSteps: [
    { kind: 'profile', title: 'Complete your profile' },
    { kind: 'welcome', title: 'Read the welcome playbook' },
    { kind: 'team', title: 'Join a team' },
    { kind: 'claim', title: 'Claim a first task' },
    { kind: 'claude', title: 'Connect Claude' },
  ] satisfies { kind: StepKind; title: string }[],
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
  ] satisfies ClearTask[],
  templates: [
    {
      title: 'Book a venue for an event',
      why: 'Without a room there is no event, and the good rooms go weeks ahead.',
      done: 'A room that fits the expected number is booked for the date, the booking is confirmed in writing, and the confirmation is in the chapter’s shared folder.',
      size: 'medium',
    },
    {
      title: 'Write the post for an event',
      why: 'Most people hear of an event from one post. A clear post fills the room.',
      done: 'A post of about 100 words says what, when, where and for whom, with the link to sign up, and is published where members and newcomers read.',
      size: 'small',
    },
    {
      title: 'Thank a speaker',
      why: 'A speaker who is thanked comes back, and tells others to come.',
      done: 'The speaker has had a note of thanks by name within three days, saying what the chapter took from the talk.',
      size: 'small',
    },
  ] satisfies ClearTask[],
};

/** The rows a chapter starts with. Their ids are random, but for the demo chapters', which keep theirs through every reset. */
export function startingRows(
  createdAt: Date,
  idOf: (kind: string, at: number) => string = () => crypto.randomUUID(),
) {
  const { playbook, onboardingSteps, exampleTasks, templates } = startingContent;
  const welcomeId = idOf('playbook', 0);
  return {
    playbooks: [{ id: welcomeId, ...playbook, createdAt }],
    onboardingSteps: onboardingSteps.map(({ title, kind }, position) => ({
      kind,
      playbookId: kind === 'welcome' ? welcomeId : null,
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
    // Saved by nobody, for no team and with no playbook: a chapter has neither yet.
    templates: templates.map((template, at) => ({
      id: idOf('template', at),
      ...template,
      teamId: null,
      playbookId: null,
      createdBy: null,
      createdAt,
    })),
  };
}
