import { McpServer } from '@modelcontextprotocol/server';
import { can, isOnBoard, whoAmISchema, type Task, type WhoAmI } from '@nucleate/shared';
import {
  filterOpenTasks,
  findPlaybookInputSchema,
  findPlaybookOutputSchema,
  formatCommentMentions,
  getTaskInputSchema,
  listOpenTasksInputSchema,
  matchPlaybooks,
  myTasksOutputSchema,
  openTasksOutputSchema,
  taskDetailOutputSchema,
  upcomingEventsOutputSchema,
  type ConnectorTaskSummary,
  type ConnectorUpcomingEvent,
  type FindPlaybookOutput,
  type MyTasksOutput,
  type OpenTasksOutput,
  type TaskDetailOutput,
  type UpcomingEventsOutput,
} from '@nucleate/shared/connector';
import { chapterStore } from '../chapter/doors';
import { chaptersOf } from '../directory/memberships';
import type { Approval } from './connector';

const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const notInChapter = {
  isError: true as const,
  content: [
    {
      type: 'text' as const,
      text: 'This person is not in the chapter that nucleate.app was connected for.',
    },
  ],
};

/**
 * Resolves the chapter and active member strictly from the token's approval: first through the
 * directory's membership check, then inside that single chapter's store. Client input never
 * chooses a chapter.
 */
async function openChapter(env: Env, { userId, chapterId }: Approval) {
  const chapter = (await chaptersOf(env, userId)).find(({ id }) => id === chapterId);
  if (!chapter) return undefined;
  const store = chapterStore(env, chapter);
  const member = await store.profileOf(userId);
  if (!member) return undefined;
  return { chapter, store, member };
}

/**
 * Who the member of an approval is in its chapter, as the web app would be told at
 * `/api/c/:chapter/me`: the chapter is looked for among the member's own, and only then is that
 * one chapter's store asked. Nothing a client sends has a say in which chapter it is.
 */
async function whoIs(env: Env, { userId, chapterId }: Approval): Promise<WhoAmI | undefined> {
  const chapter = (await chaptersOf(env, userId)).find(({ id }) => id === chapterId);
  if (!chapter) return undefined;
  const member = await chapterStore(env, chapter).memberOf(userId);
  return member && { name: member.name, chapter: chapter.name };
}

function summarizeTask(task: Task, teamNames: ReadonlyMap<string, string>): ConnectorTaskSummary {
  return {
    id: task.id,
    title: task.title,
    state: task.state,
    size: task.size,
    team: task.teamId ? (teamNames.get(task.teamId) ?? null) : null,
    due: task.due,
    holder: task.holder?.name ?? null,
    reviewer: task.reviewer?.name ?? null,
  };
}

function formatTaskLine(task: ConnectorTaskSummary): string {
  const parts = [`${task.title} (${task.size}`];
  if (task.team) parts.push(task.team);
  if (task.due) parts.push(`due ${task.due}`);
  return `- ${parts.join(', ')}) [${task.id}]`;
}

function formatMyTasksText(data: MyTasksOutput): string {
  const sections: string[] = [];
  if (data.inProgress.length > 0) {
    sections.push(`In progress:\n${data.inProgress.map(formatTaskLine).join('\n')}`);
  }
  if (data.inReview.length > 0) {
    sections.push(`Submitted for review:\n${data.inReview.map(formatTaskLine).join('\n')}`);
  }
  if (data.toReview.length > 0) {
    sections.push(`Waiting for your review:\n${data.toReview.map(formatTaskLine).join('\n')}`);
  }
  if (sections.length === 0) {
    return `You have no active tasks or pending reviews in ${data.chapter}.`;
  }
  return `Your tasks in ${data.chapter}:\n\n${sections.join('\n\n')}`;
}

function formatTaskDetailText(task: TaskDetailOutput): string {
  const lines = [
    `${task.title} (${task.state}, ${task.size}) in ${task.chapter}`,
    `Why it matters: ${task.why || 'Not specified.'}`,
    `What done looks like: ${task.done || 'Not specified.'}`,
  ];
  if (task.team) lines.push(`Team: ${task.team}`);
  if (task.playbook) lines.push(`Playbook: ${task.playbook}`);
  if (task.due) lines.push(`Due: ${task.due}`);
  if (task.holder) lines.push(`Holder: ${task.holder}`);
  if (task.reviewer) lines.push(`Reviewer: ${task.reviewer}`);
  if (task.comments.length > 0) {
    lines.push(
      'Comments:',
      ...task.comments.map((comment) => `- ${comment.author}: ${comment.body}`),
    );
  }
  return lines.join('\n');
}

function formatEventLine(event: ConnectorUpcomingEvent): string {
  const signup = event.signup ? `your sign-up: ${event.signup}` : 'not signed up';
  return `- ${event.title} (${event.startsAt}, ${event.location}; ${event.placesLeft} places left, ${signup})`;
}

/**
 * The connector's MCP server for one request, acting as the member whose approval the request's
 * token came from. Its tools are few and written for what a person wants, and each says of itself
 * whether it only reads (docs/ARCHITECTURE.md, section 8).
 *
 * It tells its client where the app is and what its icon is, both at `origin`, the address the
 * connector itself was asked at: the protocol asks a client to take an icon from its server's own
 * origin and no other. The icon is a file of the web app (`apps/web/public/icon.png`): a PNG,
 * which the protocol requires every client that draws icons to take, as it does not of a drawing.
 */
export function connectorServer(env: Env, origin: string, approval: Approval): McpServer {
  const server = new McpServer({
    name: 'nucleate.app',
    version: '1',
    websiteUrl: origin,
    icons: [{ src: `${origin}/icon.png`, mimeType: 'image/png', sizes: ['512x512'] }],
  });

  server.registerTool(
    'who_am_i',
    {
      title: 'Who am I',
      description:
        'Tells you who the person you are working with is in nucleate.app: their name, and the ' +
        'name of the Nucleate chapter they belong to. It takes nothing and changes nothing. ' +
        'Use it to address the person by name, or to check that nucleate.app is connected.',
      outputSchema: whoAmISchema,
      annotations: readOnlyAnnotations,
    },
    async () => {
      const me = await whoIs(env, approval);
      if (!me) return notInChapter;
      const text = `This is ${me.name}, of the chapter ${me.chapter}.`;
      return { content: [{ type: 'text', text }], structuredContent: me };
    },
  );

  server.registerTool(
    'list_my_tasks',
    {
      title: 'List my tasks',
      description:
        'Lists the signed-in member’s own tasks in their Nucleate chapter: tasks they are ' +
        'currently working on, tasks they submitted for review, and submitted tasks waiting for ' +
        'their review. It only reads the chapter board and changes nothing. Use it when the ' +
        'member asks what is on their plate, what they are working on, or what needs their review.',
      outputSchema: myTasksOutputSchema,
      annotations: readOnlyAnnotations,
    },
    async () => {
      const context = await openChapter(env, approval);
      if (!context) return notInChapter;
      const board = await context.store.tasksFor(approval.userId);
      if (!board) return notInChapter;
      const teamNames = new Map(board.teams.map(({ id, name }) => [id, name]));
      const inProgress = board.tasks
        .filter((task) => task.state === 'in progress' && task.holder?.id === context.member.id)
        .map((task) => summarizeTask(task, teamNames));
      const inReview = board.tasks
        .filter((task) => task.state === 'in review' && task.holder?.id === context.member.id)
        .map((task) => summarizeTask(task, teamNames));
      const toReview = board.tasks
        .filter(
          (task) =>
            task.state === 'in review' &&
            task.holder !== null &&
            can(context.member, 'review-tasks', {
              holder: task.holder.id,
              reviewer: task.reviewer?.id ?? null,
            }),
        )
        .map((task) => summarizeTask(task, teamNames));
      const data: MyTasksOutput = {
        chapter: context.chapter.name,
        inProgress,
        inReview,
        toReview,
      };
      return {
        content: [{ type: 'text', text: formatMyTasksText(data) }],
        structuredContent: data,
      };
    },
  );

  server.registerTool(
    'list_open_tasks',
    {
      title: 'List open tasks',
      description:
        'Lists published open tasks available to claim on the chapter’s board, with optional ' +
        'filters for team name and task size (small, medium, or large). It only reads published ' +
        'board tasks and changes nothing. Use it when the member asks what open tasks they can ' +
        'pick up or wants to browse open work for a team.',
      inputSchema: listOpenTasksInputSchema,
      outputSchema: openTasksOutputSchema,
      annotations: readOnlyAnnotations,
    },
    async ({ team, size }) => {
      const context = await openChapter(env, approval);
      if (!context) return notInChapter;
      const board = await context.store.tasksFor(approval.userId);
      if (!board) return notInChapter;
      const teamNames = new Map(board.teams.map(({ id, name }) => [id, name]));
      const openTasks = filterOpenTasks(board.tasks, teamNames, { team, size }).map((task) =>
        summarizeTask(task, teamNames),
      );
      const data: OpenTasksOutput = { chapter: context.chapter.name, tasks: openTasks };
      const text =
        openTasks.length > 0
          ? `Open tasks in ${data.chapter}:\n${openTasks.map(formatTaskLine).join('\n')}`
          : `There are no matching open tasks on the board in ${data.chapter}.`;
      return { content: [{ type: 'text', text }], structuredContent: data };
    },
  );

  server.registerTool(
    'get_task',
    {
      title: 'Get task details',
      description:
        'Reads the full details of a single task the member can see in their chapter, including ' +
        'why it matters, what done looks like, status, size, team, owner, reviewer, due date, and ' +
        'board comments. It only reads and changes nothing. Use it after listing tasks when the ' +
        'member wants full context on a specific task.',
      inputSchema: getTaskInputSchema,
      outputSchema: taskDetailOutputSchema,
      annotations: readOnlyAnnotations,
    },
    async ({ taskId }) => {
      const context = await openChapter(env, approval);
      if (!context) return notInChapter;
      const board = await context.store.tasksFor(approval.userId);
      if (!board) return notInChapter;
      const task = board.tasks.find((entry) => entry.id === taskId);
      if (!task) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'That task was not found or is not visible to you.' }],
        };
      }
      const teamNames = new Map(board.teams.map(({ id, name }) => [id, name]));
      const playbookTitles = new Map(board.playbooks.map(({ id, title }) => [id, title]));
      let taskComments: TaskDetailOutput['comments'] = [];
      if (isOnBoard(task.state)) {
        const activity = await context.store.activityFor(approval.userId, task.id);
        if (activity && 'activity' in activity) {
          taskComments = activity.activity
            .filter((entry) => entry.kind === 'comment')
            .map((comment) => ({
              id: comment.id,
              author: comment.by.name,
              at: comment.at,
              body: formatCommentMentions(comment.body, comment.mentions),
              editedAt: comment.editedAt,
            }));
        }
      }
      const data: TaskDetailOutput = {
        id: task.id,
        chapter: context.chapter.name,
        title: task.title,
        why: task.why,
        done: task.done,
        state: task.state,
        size: task.size,
        team: task.teamId ? (teamNames.get(task.teamId) ?? null) : null,
        playbook: task.playbookId ? (playbookTitles.get(task.playbookId) ?? null) : null,
        due: task.due,
        holder: task.holder?.name ?? null,
        reviewer: task.reviewer?.name ?? null,
        suggestedBy: task.suggestedBy,
        submission: task.submission,
        comments: taskComments,
      };
      return {
        content: [{ type: 'text', text: formatTaskDetailText(data) }],
        structuredContent: data,
      };
    },
  );

  server.registerTool(
    'find_playbook',
    {
      title: 'Find a playbook',
      description:
        'Searches the chapter’s published playbooks by topic and returns matching guides with ' +
        'their title, category, purpose, owner, and full text. It only reads published playbooks ' +
        'and changes nothing. Use it when the member asks how their chapter runs something or ' +
        'needs guidance on a topic.',
      inputSchema: findPlaybookInputSchema,
      outputSchema: findPlaybookOutputSchema,
      annotations: readOnlyAnnotations,
    },
    async ({ topic }) => {
      const context = await openChapter(env, approval);
      if (!context) return notInChapter;
      const guides = await context.store.playbooksFor(approval.userId);
      if (!guides) return notInChapter;
      const matched = matchPlaybooks(guides, topic);
      const data: FindPlaybookOutput = { chapter: context.chapter.name, playbooks: matched };
      const text =
        matched.length > 0
          ? matched
              .map(
                (guide) => `${guide.title} (${guide.category})\n${guide.purpose}\n\n${guide.body}`,
              )
              .join('\n\n---\n\n')
          : `No published playbooks in ${data.chapter} matched that topic.`;
      return { content: [{ type: 'text', text }], structuredContent: data };
    },
  );

  server.registerTool(
    'list_upcoming_events',
    {
      title: 'List upcoming events',
      description:
        'Lists upcoming published events in the member’s chapter with dates, location, audience, ' +
        'available places, the member’s own sign-up status, and crew roles. It only reads ' +
        'published events and changes nothing. Use it when the member asks what events are coming ' +
        'up, whether they are signed up, or what event roles need help.',
      outputSchema: upcomingEventsOutputSchema,
      annotations: readOnlyAnnotations,
    },
    async () => {
      const context = await openChapter(env, approval);
      if (!context) return notInChapter;
      const listed = await context.store.eventsFor(approval.userId);
      if (!listed || listed === 'member-changed') return notInChapter;
      const upcoming: ConnectorUpcomingEvent[] = [];
      for (const summary of listed.upcoming) {
        const detail = await context.store.eventFor(approval.userId, summary.id);
        if (!detail || detail === 'member-changed') continue;
        const crew = await context.store.crewFor(approval.userId, summary.id);
        const crewRoles =
          crew && typeof crew !== 'string'
            ? crew.roles.map(({ name, holder }) => ({ name, holder }))
            : [];
        upcoming.push({
          id: detail.id,
          title: detail.title,
          description: detail.description,
          location: detail.location,
          audience: detail.audience,
          startsAt: detail.startsAt,
          endsAt: detail.endsAt,
          placesLeft: detail.placesLeft,
          signupOpen: detail.signupOpen,
          signup: detail.signup,
          crewRoles,
          ...(detail.attendees !== undefined && {
            attendees: detail.attendees.map(({ name }) => name),
          }),
        });
      }
      const data: UpcomingEventsOutput = { chapter: context.chapter.name, events: upcoming };
      const text =
        upcoming.length > 0
          ? `Upcoming events in ${data.chapter}:\n${upcoming.map(formatEventLine).join('\n')}`
          : `There are no upcoming published events in ${data.chapter}.`;
      return { content: [{ type: 'text', text }], structuredContent: data };
    },
  );

  return server;
}
