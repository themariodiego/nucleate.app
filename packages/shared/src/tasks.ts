import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

/**
 * How long a task's title may be, each of its texts (why it matters, what done looks like, and the
 * note a submission is handed in with), the reason it is given back with, and of a submission's
 * links how many at most and how long each.
 */
export const taskLimits = { title: 80, text: 600, reason: 140, links: 5, link: 2048 } as const;

/**
 * How many tasks one member may hold at a time (story 3.3): the fourth claim is refused. A task in
 * review is still held (story 3.4): it is its holder's until it is approved, and if it is sent back
 * it is in their hands again with no room to be made for it.
 */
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
 * The states in which a task has a holder: somebody is working on it, or has handed it in and
 * waits for its review (story 3.4). Both count toward `mostHeld`.
 */
export const heldStates = ['in progress', 'in review'] as const satisfies BoardState[];
export type HeldState = (typeof heldStates)[number];

/** Whether a task that stands so is in somebody's hands. */
export const isHeld = (state: TaskState): state is HeldState =>
  heldStates.some((one) => one === state);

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
  // Given back by its holder, with a reason (story 3.3), or handed in for review by its holder,
  // with a note and at least one link (story 3.4).
  'in progress': ['open', 'in review'],
  // Reviewed (story 3.5): approved, which is the end of it, or sent back to its holder with a
  // comment, in whose hands it is again. Nothing moves a task that is done.
  'in review': ['done', 'in progress'],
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
 * A template (story 3.8): a task's words, kept for the next task like it, and nothing of the task
 * itself. The title, why it matters, what done looks like, the size, and the team and the playbook
 * where it names one; never the task's state, its holder, its publisher or its due date, which is
 * each task's own. What saving one sends is read here, by the page before it sends and by the
 * route before any store is.
 */
export const newTemplateSchema = z.object(content).omit({ due: true });
export type NewTemplate = z.infer<typeof newTemplateSchema>;

/** A template as a member who may publish is told it: its words, by the id it is deleted by. */
export const templateSchema = z.object({
  id: z.string(),
  title: z.string(),
  why: z.string(),
  done: z.string(),
  size: z.enum(taskSizes),
  teamId: z.string().nullable(),
  playbookId: z.string().nullable(),
});
export type Template = z.infer<typeof templateSchema>;

/** A task's words as a template keeps them: the one reading of what a template is, for the page that saves one from a task and for the tests. */
export const templateOf = ({
  title,
  why,
  done,
  size,
  teamId,
  playbookId,
}: Pick<Task, keyof NewTemplate>): NewTemplate => ({ title, why, done, size, teamId, playbookId });

/**
 * Why a template was not saved: its team or its playbook is none of this chapter's, or the chapter
 * has a template of this title already (`templateExists`): a chapter has one of each title, so
 * that a menu of them never offers one name twice.
 */
export const templateRefusedSchema = z.object({
  refused: z.enum(['noTeam', 'noPlaybook', 'templateExists']),
});
export type TemplateRefused = z.infer<typeof templateRefusedSchema>;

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

/**
 * A link a submission names as proof (story 3.4): a web address that begins `https://`, kept as it
 * was given and shown as it was given. Nothing of the address's page is ever fetched.
 */
export const httpsLinkSchema = z
  .url({ protocol: /^https$/, hostname: z.regexes.domain })
  .max(taskLimits.link);

/**
 * What handing a task in sends (story 3.4): a note on what was done, a few lines at most, and the
 * links that prove it, at least one and at most `taskLimits.links`, each once: a link listed twice
 * is refused, named on the list, rather than kept once unseen. The one rule for it, asked by the
 * page before it sends, by the route before any store is, and by the tests.
 */
export const submitSchema = z.strictObject({
  note: text.min(1),
  links: z
    .array(httpsLinkSchema)
    .min(1)
    .max(taskLimits.links)
    .refine((links) => new Set(links).size === links.length),
});
export type Submit = z.infer<typeof submitSchema>;

/**
 * What sending a task back sends (story 3.5): the reviewer's comment, a few lines at most, kept
 * with the task and shown at the top of its page to whoever holds it.
 */
export const sendBackSchema = z.object({ comment: text.min(1) });
export type SendBack = z.infer<typeof sendBackSchema>;

/**
 * What happens to a task on the board, as its events are kept (stories 3.3 to 3.5): who claimed it,
 * who assigned it and to whom, who gave it back and why, who handed it in, who approved it or sent
 * it back and with what comment; and (story 3.7) that its holder said they were still on it when
 * asked, or did not answer, so that the chapter's store returned it to Open. A task's activity
 * (story 3.6) tells them in order.
 */
export const taskEventKinds = [
  'claimed',
  'assigned',
  'given-back',
  'submitted',
  'approved',
  'sent-back',
  'still-on-it',
  'returned',
] as const;
export type TaskEventKind = (typeof taskEventKinds)[number];

/**
 * The ways a task on the board moves (stories 3.3 to 3.5), each a route of its own under the task,
 * and (story 3.7) the holder's two answers to the question whether they are still on it, which move
 * nothing on the board but are asked of the task the same way.
 */
export const taskMoves = [
  'claim',
  'give-back',
  'assign',
  'submit',
  'approve',
  'send-back',
  'still-on-it',
  'snooze',
] as const;
export type TaskMove = (typeof taskMoves)[number];

/** A member as a task names them, its holder or its reviewer, as the chapter's members see them: by name, with their photo's name. */
export const shownMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  photo: z.string().nullable(),
});
export type ShownMember = z.infer<typeof shownMemberSchema>;

/** A submission as a task is told it (story 3.4): the note, the links as they were given, and when it was handed in. */
export const submissionSchema = z.object({
  note: z.string(),
  links: z.array(z.string()),
  at: z.iso.datetime(),
  /** True when the submission was sent through the member's Claude connector. */
  viaClaude: z.boolean().optional(),
});
export type Submission = z.infer<typeof submissionSchema>;

/**
 * Who reviews a task (answer A7), the one rule for it: its team's coordinator; if the team has
 * none, or the coordinator did the work, whoever published the task; failing that, any lead. Each
 * is named by their id in the chapter, or null where there is nobody for it; `leads` are those
 * who could, in the order the chapter prefers them. Whoever holds the task never reviews their
 * own work, so the first candidate who is not the holder is the reviewer, or null when there is
 * none, which only a chapter whose one lead holds the task comes to. Who may then approve or send
 * the work back is `can(actor, 'review-tasks', task)` (story 3.5): the reviewer named here, or
 * any lead, and never the holder.
 */
export function reviewerOf(
  {
    coordinator,
    publisher,
    leads,
  }: { coordinator: string | null; publisher: string | null; leads: readonly string[] },
  holder: string,
): string | null {
  const candidates = [coordinator, publisher, ...leads];
  return candidates.find((one): one is string => one !== null && one !== holder) ?? null;
}

/**
 * A task, as a member of its chapter who may see it is told it. `example` marks the tasks every
 * chapter starts with; `suggestedBy` is the name of the member who suggested it, if one did, and
 * `yours` says that it was the member who reads it: a name would not, since two may share one.
 * `holder` is who works on it while it is in progress, and whose it stays while it is in review
 * (story 3.3), and `givenBack` who last gave it back and why, while it is open again. While it is
 * held, `reviewer` is who will review it (`reviewerOf`, answer A7), and while it is in review, and
 * once it is done, `submission` is what was handed in (story 3.4; the evidence that was reviewed
 * stays with a done task). Once it is done, `holder` is who did the work and `approved` who
 * approved it, when, and the XP the work earned (story 3.5); while it is in
 * progress after being sent back, `sentBack` is the reviewer's comment, by name, until the holder
 * hands it in again. While it is in progress (story 3.7), `asked` is when its holder was asked
 * whether they are still on it, while the question stands unanswered, and `snoozedUntil` until when
 * the holder snoozed the nudges about it; both null otherwise.
 */
export const taskSchema = z.object({
  event: z.object({ id: z.string(), title: z.string() }).optional(),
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
  holder: shownMemberSchema.nullable(),
  givenBack: z.object({ by: z.string(), reason: z.string() }).nullable(),
  reviewer: shownMemberSchema.nullable(),
  submission: submissionSchema.nullable(),
  sentBack: z.object({ by: z.string(), comment: z.string(), at: z.iso.datetime() }).nullable(),
  approved: z
    .object({ by: shownMemberSchema, xp: z.number().int(), at: z.iso.datetime() })
    .nullable(),
  asked: z.iso.datetime().nullable(),
  snoozedUntil: z.iso.datetime().nullable(),
});
export type Task = z.infer<typeof taskSchema>;

/**
 * A chapter's tasks, for one of its members: the published ones, oldest first, and then, newest
 * first, what is not on the board and theirs to see: every draft and suggestion for a member who
 * may publish, and for anybody else their own suggestions. With them, what a task is written
 * with: the chapter's teams and playbooks by name, what each size earns, and the time zone a due
 * date is a day of; and (story 3.8) the chapter's templates, for a member who may publish, who
 * alone starts a task from one, and none for anybody else.
 */
export const tasksSchema = z.object({
  tasks: z.array(taskSchema),
  teams: z.array(z.object({ id: z.string(), name: z.string() })),
  playbooks: z.array(z.object({ id: z.string(), title: z.string() })),
  templates: z.array(templateSchema),
  xp: z.object({ small: z.number(), medium: z.number(), large: z.number() }),
  timeZone: z.string(),
});
export type Tasks = z.infer<typeof tasksSchema>;

/**
 * What a chapter's store tells its open tabs (story 3.2): one word for each kind of change, and
 * nothing of the change itself. A tab asks for what it shows anew, through the routes, which tell
 * each member only what they may see.
 */
export const membershipEndedReason = 'No longer a member';

export const liveEvents = {
  membershipEnded: 'membership.ended',
  tasks: 'tasks.changed',
  events: 'events.changed',
  eventProgress: 'event-progress.changed',
  proposals: 'proposals.changed',
  notifications: 'notifications.changed',
  onboarding: 'onboarding.changed',
  /** The list of who is working now changed (story 7.3). */
  working: 'working.changed',
} as const;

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
 * (`holdLimit`); the member it is to go to is nobody here (`noMember`); it is to be taken from
 * its holder with no reason said (`noReason`, answer A36); or (story 3.7) its holder snoozes a
 * nudge a second time (`snoozed`).
 */
export const taskRefusedSchema = z.object({
  refused: z.enum([
    'noTeam',
    'noPlaybook',
    'moved',
    'gone',
    'holdLimit',
    'noMember',
    'noReason',
    'snoozed',
  ]),
});
export type TaskRefused = z.infer<typeof taskRefusedSchema>;

/**
 * What a member is told of, in the plain list of story 3.3: a task was assigned to them, a
 * suggestion of theirs was published, (answer A36) a task they held was taken back by a lead or
 * coordinator, or given to somebody else, (story 3.4) work waits for their review, (story 3.5)
 * their work was approved, or sent back with changes asked, (story 3.6) somebody mentioned
 * them in a comment on a task, and (story 3.7) the nudges: a task they hold is due in two days, or
 * today; a task they hold has gone quiet, and are they still on it; and, when its holder did not
 * answer and the task is open again, to the holder (`unanswered`) and to the task's coordinator
 * (`returned`).
 */
export const notificationKinds = [
  'assigned',
  'published',
  'taken-back',
  'reassigned',
  'submitted',
  'approved',
  'sent-back',
  'mentioned',
  'due-soon',
  'due-today',
  'quiet',
  'returned',
  'unanswered',
] as const;
export type NotificationKind = (typeof notificationKinds)[number];

/**
 * One thing a member is told (story 3.3, answer A4): what happened, which task, by whom, and when;
 * for a task given to somebody else, to whom (`to`, by name; null for every other kind). A nudge
 * (story 3.7) is nobody's doing: its `by` is the member it is for, and the sentence leaves it out;
 * `over` marks a question that no longer stands, answered or the task gone from the holder's hands,
 * and is false for everything else. The chapter's store keeps each for its member alone, and tells
 * it to nobody else.
 */
export const notificationSchema = z.object({
  id: z.string(),
  kind: z.enum(notificationKinds),
  task: z.object({ id: z.string(), title: z.string() }),
  by: z.string(),
  to: z.string().nullable(),
  at: z.iso.datetime(),
  over: z.boolean(),
});
export type Notification = z.infer<typeof notificationSchema>;

/** The subject reached when its owner opens a task, grouped feed, event, playbook, partner or feedback notification. */
export const notificationTargetSchema = z.object({
  kind: z.enum([
    'task',
    'session',
    'event',
    'member',
    'playbook',
    'scheduled-event',
    'wrap-up',
    'partner',
    'feedback',
  ]),
  id: z.string(),
});
export type NotificationTarget = z.infer<typeof notificationTargetSchema>;
export const notificationReadSchema = z.object({ expectedMember: idInChapterSchema });
export const notificationOpenedSchema = z.object({ subject: notificationTargetSchema });

const partnerNoticeBase = {
  id: z.string(),
  at: z.iso.datetime(),
  dueDate: z.iso.date(),
  subject: z.object({ kind: z.literal('partner'), id: z.string(), title: z.string() }),
};

/** A member's notifications, newest first, and at most the newest hundred. */
export const notificationsSchema = z.object({
  notifications: z.array(
    z.union([
      notificationSchema,
      z.object({
        id: z.string(),
        kind: z.literal('event-reminder'),
        at: z.iso.datetime(),
        subject: z.object({
          kind: z.literal('scheduled-event'),
          id: z.string(),
          title: z.string(),
        }),
      }),
      z.object({ ...partnerNoticeBase, kind: z.literal('partner-next-step-overdue') }),
      z.object({ ...partnerNoticeBase, kind: z.literal('partner-renewal-soon') }),
      z.object({
        id: z.string(),
        kind: z.literal('suggestion'),
        at: z.iso.datetime(),
        by: z.string(),
        subject: z.object({ kind: z.literal('playbook'), id: z.string(), title: z.string() }),
      }),
      z.object({
        id: z.string(),
        kind: z.literal('feedback-status'),
        at: z.iso.datetime(),
        by: z.string(),
        status: z.enum(['new', 'planned', 'done', 'not_now']),
        subject: z.object({ kind: z.literal('feedback'), id: z.string(), title: z.string() }),
      }),
      z.object({
        id: z.string(),
        kind: z.literal('feed'),
        at: z.iso.datetime(),
        subject: z.object({
          kind: z.enum(['task', 'session', 'event', 'member', 'wrap-up']),
          id: z.string(),
          title: z.string(),
        }),
        cheers: z.number().int().nonnegative(),
        comments: z.number().int().nonnegative(),
      }),
    ]),
  ),
});
export type Notifications = z.infer<typeof notificationsSchema>;
