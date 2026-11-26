import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

/** How long a task's title may be, and each of its two texts: why it matters, what done looks like. */
export const taskLimits = { title: 80, text: 600 } as const;

/** The sizes of a task. Each earns the XP its chapter's settings give that size. */
export const taskSizes = ['small', 'medium', 'large'] as const;
export type TaskSize = (typeof taskSizes)[number];

/**
 * Where a task stands, as far as story 3.1 takes it. `suggested`: a member's, waiting for somebody
 * who may publish. `draft`: not published yet. `open`: published, and on the board. `declined`: a
 * suggestion that was decided against. Claiming, review and done add their states (stories 3.3
 * to 3.5).
 */
export const taskStates = ['suggested', 'draft', 'open', 'declined'] as const;
export type TaskState = (typeof taskStates)[number];

/**
 * The states of a task that is not on the board: a suggestion, a draft, and a suggestion that was
 * decided against. Every other state, today `open` and from story 3.3 on those of a task
 * somebody holds, is on the board, where what a task says is no longer written.
 */
export const offBoardStates = ['suggested', 'draft', 'declined'] as const satisfies TaskState[];
export type OffBoardState = (typeof offBoardStates)[number];

/** Whether a task that stands so is not on the board. The one reading of it, for the store and the screens. */
export const isOffBoard = (state: TaskState): state is OffBoardState =>
  offBoardStates.some((one) => one === state);

/**
 * The moves a task can make, as a table: from each state, the states it may be written as. A
 * state that names itself can be written where it stands: a draft is saved again, and deciding
 * against a suggestion a second time answers as the first did. Nothing else stays where it is.
 */
const moves: Record<TaskState, readonly TaskState[]> = {
  suggested: ['open', 'declined'],
  draft: ['draft', 'open'],
  // A suggestion decided against can still be published: the decision can be taken back.
  declined: ['declined', 'open'],
  // What a published task does next is stories 3.3 to 3.5.
  open: [],
};

/**
 * Whether a task that is `from` may be written as `to`. Only a task that is not on the board is
 * written at all, which is asked before the table. So no move that a later story adds for a task
 * on the board lets this write it.
 */
export const canBecome = (from: TaskState, to: TaskState): boolean =>
  isOffBoard(from) && moves[from].includes(to);

/** Words of several lines, as a task keeps them: without the spaces around them. */
const text = z.string().trim().max(taskLimits.text);

const content = {
  title: oneLine(taskLimits.title),
  why: text,
  done: text,
  teamId: idInChapterSchema.nullable(),
  size: z.enum(taskSizes),
  /** The last day to finish it: a day of the chapter's calendar, and no moment. */
  due: z.iso.date().nullable(),
  playbookId: idInChapterSchema.nullable(),
};

/**
 * The one rule of publishing (story 3.1, answer A32): a task on the board says why it matters and
 * what done looks like. A draft and a suggestion may still lack either. These are the fields it
 * asks for, beside the title, which every task has; the page marks them by this list.
 */
export const neededToPublish = ['why', 'done'] as const;
type Said = Record<(typeof neededToPublish)[number], string> & { state: TaskState };
const says = (field: (typeof neededToPublish)[number]) => (task: Said) =>
  task.state !== 'open' || task[field] !== '';
// Each refusal names its field, and both are found at once, for the page that asks here too.
const [whyNamed, doneNamed] = [{ path: ['why'] }, { path: ['done'] }];

/**
 * What writing a new task sends: what it says, and where it is to stand. A member suggests; a
 * draft and a published task are for a member who may publish.
 */
export const newTaskSchema = z
  .object({ ...content, state: z.enum(['suggested', 'draft', 'open']) })
  .refine(says('why'), whyNamed)
  .refine(says('done'), doneNamed);
export type NewTask = z.infer<typeof newTaskSchema>;

/**
 * What changing a task that is not on the board sends: all it says, kept as a draft or published,
 * or the decision against a suggestion, which says nothing else.
 */
export const taskChangeSchema = z.union([
  z
    .object({ ...content, state: z.enum(['draft', 'open']) })
    .refine(says('why'), whyNamed)
    .refine(says('done'), doneNamed),
  z.strictObject({ state: z.literal('declined') }),
]);
export type TaskChange = z.infer<typeof taskChangeSchema>;

/**
 * A task, as a member of its chapter who may see it is told it. `example` marks the tasks every
 * chapter starts with; `suggestedBy` is the name of the member who suggested it, if one did, and
 * `yours` says that it was the member who reads it: a name would not, since two may share one.
 */
export const taskSchema = z.object({
  id: z.string(),
  title: z.string(),
  why: z.string(),
  done: z.string(),
  teamId: z.string().nullable(),
  size: z.enum(taskSizes),
  due: z.string().nullable(),
  playbookId: z.string().nullable(),
  state: z.enum(taskStates),
  example: z.boolean(),
  suggestedBy: z.string().nullable(),
  yours: z.boolean(),
});
export type Task = z.infer<typeof taskSchema>;

/**
 * A chapter's tasks, for one of its members: the published ones, oldest first, and then, newest
 * first, what is not on the board and theirs to see: every draft and suggestion for a member who
 * may publish, and for anybody else their own suggestions. With them, what a task is written
 * with: the chapter's teams and playbooks by name, what each size earns, and the time zone a due
 * date is a day of.
 */
export const tasksSchema = z.object({
  tasks: z.array(taskSchema),
  teams: z.array(z.object({ id: z.string(), name: z.string() })),
  playbooks: z.array(z.object({ id: z.string(), title: z.string() })),
  xp: z.object({ small: z.number(), medium: z.number(), large: z.number() }),
  timeZone: z.string(),
});
export type Tasks = z.infer<typeof tasksSchema>;

/**
 * Why a task was not written, but for one that is not there (404): its team or its playbook is
 * none of this chapter's, or the task is no longer where the change takes it from: published or
 * decided on a moment ago, by somebody else.
 */
export const taskRefusedSchema = z.object({ refused: z.enum(['noTeam', 'noPlaybook', 'moved']) });
export type TaskRefused = z.infer<typeof taskRefusedSchema>;
