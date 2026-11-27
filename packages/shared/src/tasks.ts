import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

/** How long a task's title may be, each of its two texts (why it matters, what done looks like), and the reason it is given back with. */
export const taskLimits = { title: 80, text: 600, reason: 140 } as const;

/** How many tasks one member may hold at a time (story 3.3): the fourth claim is refused. */
export const mostHeld = 3;

/** The sizes of a task. Each earns the XP its chapter's settings give that size. */
export const taskSizes = ['small', 'medium', 'large'] as const;
export type TaskSize = (typeof taskSizes)[number];

/**
 * The columns of the board, in their order: a published task that nobody holds, one somebody is
 * working on, one handed in and waiting for its review, and one approved. Story 3.2 shows them;
 * what moves a task along them is stories 3.3 to 3.5.
 */
export const boardStates = ['open', 'in progress', 'in review', 'done'] as const;
export type BoardState = (typeof boardStates)[number];

/**
 * Where a task stands. `suggested`: a member's, waiting for somebody who may publish. `draft`: not
 * published yet. `declined`: a suggestion that was decided against. The rest are the board's
 * columns (`boardStates`).
 */
export const taskStates = ['suggested', 'draft', ...boardStates, 'declined'] as const;
export type TaskState = (typeof taskStates)[number];

/**
 * The states of a task that is not on the board: a suggestion, a draft, and a suggestion that was
 * decided against. Every other state is a column of the board, where what a task says is no
 * longer written.
 */
export const offBoardStates = ['suggested', 'draft', 'declined'] as const satisfies TaskState[];
export type OffBoardState = (typeof offBoardStates)[number];

/** Whether a task that stands so is not on the board. The one reading of it, for the store and the screens. */
export const isOffBoard = (state: TaskState): state is OffBoardState =>
  offBoardStates.some((one) => one === state);

/** Whether a task that stands so is on the board, and in which column. */
export const isOnBoard = (state: TaskState): state is BoardState => !isOffBoard(state);

/**
 * The moves a task can make, as a table: from each state, the states it may go to. A state that
 * names itself can be written where it stands: a draft is saved again, and deciding against a
 * suggestion a second time answers as the first did. Nothing else stays where it is.
 */
const moves: Record<TaskState, readonly TaskState[]> = {
  suggested: ['open', 'declined'],
  draft: ['draft', 'open'],
  // A suggestion decided against can still be published: the decision can be taken back.
  declined: ['declined', 'open'],
  // Claimed by a member, or assigned to one by a lead or coordinator (story 3.3).
  open: ['in progress'],
  // Given back by its holder, with a reason (story 3.3). Handing it in is story 3.4.
  'in progress': ['open'],
  // What a task in review does next is story 3.5: nothing moves it yet.
  'in review': [],
  done: [],
};

/** Whether a task that is `from` may go to `to`: the one table of moves, asked before any is made. */
export const canBecome = (from: TaskState, to: TaskState): boolean => moves[from].includes(to);

/**
 * Whether what a task says may be written as it goes from `from` to `to`. Only a task that is not
 * on the board is written at all, which is asked before the table: the moves of a task on the
 * board change who holds it, never its words, so a change sent as "open" to a task somebody holds
 * writes nothing over.
 */
export const canBeWritten = (from: TaskState, to: TaskState): boolean =>
  isOffBoard(from) && canBecome(from, to);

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

/** What giving a task back sends (story 3.3): why, in one short line, kept with the task for whoever takes it next. */
export const giveBackSchema = z.object({ reason: oneLine(taskLimits.reason) });
export type GiveBack = z.infer<typeof giveBackSchema>;

/**
 * What assigning a task sends (story 3.3): the member who is to hold it, by their id in the
 * chapter, and, for a task somebody holds already (answer A36), why it is taken from them, in one
 * short line kept with the task.
 */
export const assignSchema = z.object({
  member: idInChapterSchema,
  reason: oneLine(taskLimits.reason).optional(),
});
export type Assign = z.infer<typeof assignSchema>;

/** The three ways a task on the board moves (story 3.3), each a route of its own under the task. */
export const taskMoves = ['claim', 'give-back', 'assign'] as const;
export type TaskMove = (typeof taskMoves)[number];

/** Who holds a task, as its chapter's members see them: by name, with their photo's name. */
export const holderSchema = z.object({
  id: z.string(),
  name: z.string(),
  photo: z.string().nullable(),
});
export type Holder = z.infer<typeof holderSchema>;

/**
 * A task, as a member of its chapter who may see it is told it. `example` marks the tasks every
 * chapter starts with; `suggestedBy` is the name of the member who suggested it, if one did, and
 * `yours` says that it was the member who reads it: a name would not, since two may share one.
 * `holder` is who works on it while it is in progress (story 3.3), and `givenBack` who last gave
 * it back and why, while it is open again.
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
  holder: holderSchema.nullable(),
  givenBack: z.object({ by: z.string(), reason: z.string() }).nullable(),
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
 * What a chapter's store tells its open tabs (story 3.2): one word for each kind of change, and
 * nothing of the change itself. A tab asks for what it shows anew, through the routes, which tell
 * each member only what they may see.
 */
export const liveEvents = { tasks: 'tasks.changed' } as const;

/**
 * What a member narrows the board by (story 3.2): one team or any, one size or any, and whether
 * only their own tasks are shown, those they hold or suggested. The browser keeps it for each
 * member in each chapter, and reads it back by this schema.
 */
export const boardFilterSchema = z.object({
  team: z.string().nullable(),
  size: z.enum(taskSizes).nullable(),
  mine: z.boolean(),
});
export type BoardFilter = z.infer<typeof boardFilterSchema>;
/** No filter: every task of every team and size, everybody's. */
export const noFilter: BoardFilter = { team: null, size: null, mine: false };

/** Whether a task is shown under a filter. "Mine" is what the reader suggested and what they hold: the reader by their id in the chapter. */
export const passesFilter = (task: Task, filter: BoardFilter, reader: string): boolean =>
  (filter.team === null || task.teamId === filter.team) &&
  (filter.size === null || task.size === filter.size) &&
  (!filter.mine || task.yours || task.holder?.id === reader);

/**
 * Why a task was not written, but for one that is not there (404): its team or its playbook is
 * none of this chapter's; the task is no longer where the change takes it from (`moved`: published
 * or decided on a moment ago, by somebody else); it has gone to somebody who claimed it or was
 * given it a moment before (`gone`, story 3.3); whoever is to hold it holds `mostHeld` already
 * (`holdLimit`); the member it is to go to is nobody here (`noMember`); or it is to be taken from
 * its holder with no reason said (`noReason`, answer A36).
 */
export const taskRefusedSchema = z.object({
  refused: z.enum(['noTeam', 'noPlaybook', 'moved', 'gone', 'holdLimit', 'noMember', 'noReason']),
});
export type TaskRefused = z.infer<typeof taskRefusedSchema>;

/**
 * What a member is told of, in the plain list of story 3.3: a task was assigned to them, a
 * suggestion of theirs was published, and (answer A36) a task they held was taken back by a lead
 * or coordinator, or given to somebody else.
 */
export const notificationKinds = ['assigned', 'published', 'taken-back', 'reassigned'] as const;

/**
 * One thing a member is told (story 3.3, answer A4): what happened, which task, by whom, and when;
 * for a task given to somebody else, to whom (`to`, by name; null for every other kind). The
 * chapter's store keeps each for its member alone, and tells it to nobody else.
 */
export const notificationSchema = z.object({
  id: z.string(),
  kind: z.enum(notificationKinds),
  task: z.object({ id: z.string(), title: z.string() }),
  by: z.string(),
  to: z.string().nullable(),
  at: z.iso.datetime(),
});
export type Notification = z.infer<typeof notificationSchema>;

/** A member's notifications, newest first, and at most the newest hundred. */
export const notificationsSchema = z.object({ notifications: z.array(notificationSchema) });
export type Notifications = z.infer<typeof notificationsSchema>;
