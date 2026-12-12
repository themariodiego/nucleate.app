import type { McpServer } from '@modelcontextprotocol/server';
import { can, isOnBoard } from '@nucleate/shared';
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
  type ConnectorUpcomingEvent,
  type FindPlaybookOutput,
  type MyTasksOutput,
  type OpenTasksOutput,
  type TaskDetailOutput,
  type UpcomingEventsOutput,
} from '@nucleate/shared/connector';
import type { Approval } from './connector';
import {
  formatEventLine,
  formatMyTasksText,
  formatTaskDetailText,
  formatTaskLine,
  summarizeTask,
} from './format';
import { hasScope, missingScope, notInChapter, openChapter, readOnlyAnnotations } from './tools';

/**
 * Registers the chapter-scoped read-only tools for tasks, playbooks, and upcoming events.
 * Every handler opens the member's own chapter strictly from `approval` before touching any store.
 */
export function registerReadTools(server: McpServer, env: Env, approval: Approval): void {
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
      if (!hasScope(approval, 'chapter:read')) return missingScope('chapter:read');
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
      if (!hasScope(approval, 'chapter:read')) return missingScope('chapter:read');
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
      if (!hasScope(approval, 'chapter:read')) return missingScope('chapter:read');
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
              ...(comment.viaClaude && { viaClaude: true }),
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
      if (!hasScope(approval, 'chapter:read')) return missingScope('chapter:read');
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
      if (!hasScope(approval, 'chapter:read')) return missingScope('chapter:read');
      const context = await openChapter(env, approval);
      if (!context) return notInChapter;
      const listed = await context.store.eventsFor(approval.userId);
      if (!listed || listed === 'member-changed') return notInChapter;
      const loaded = await Promise.all(
        listed.upcoming.map(async (summary) => {
          const [detail, crew] = await Promise.all([
            context.store.eventFor(approval.userId, summary.id),
            context.store.crewFor(approval.userId, summary.id),
          ]);
          if (!detail || detail === 'member-changed') return null;
          const crewRoles =
            crew && typeof crew !== 'string'
              ? crew.roles.map(({ name, holder }) => ({ name, holder }))
              : [];
          const event: ConnectorUpcomingEvent = {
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
          };
          return event;
        }),
      );
      const upcoming = loaded.filter((event): event is ConnectorUpcomingEvent => event !== null);
      const data: UpcomingEventsOutput = { chapter: context.chapter.name, events: upcoming };
      const text =
        upcoming.length > 0
          ? `Upcoming events in ${data.chapter}:\n${upcoming.map(formatEventLine).join('\n')}`
          : `There are no upcoming published events in ${data.chapter}.`;
      return { content: [{ type: 'text', text }], structuredContent: data };
    },
  );
}
