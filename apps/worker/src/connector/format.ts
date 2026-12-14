import type { Task } from '@nucleate/shared';
import type {
  ConnectorTaskSummary,
  ConnectorUpcomingEvent,
  MyTasksOutput,
  TaskDetailOutput,
} from '@nucleate/shared/connector';

/** Turns a chapter task into the compact summary shape returned by connector list tools. */
export function summarizeTask(
  task: Task,
  teamNames: ReadonlyMap<string, string>,
): ConnectorTaskSummary {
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

/** Formats one task summary as a single human-readable bullet line. */
export function formatTaskLine(task: ConnectorTaskSummary): string {
  const parts = [`${task.title} (${task.size}`];
  if (task.team) parts.push(task.team);
  if (task.due) parts.push(`due ${task.due}`);
  return `- ${parts.join(', ')}) [${task.id}]`;
}

/** Formats the response text for `list_my_tasks`. */
export function formatMyTasksText(data: MyTasksOutput): string {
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

/** Formats the response text for `get_task`, including submission details and comments when present. */
export function formatTaskDetailText(task: TaskDetailOutput): string {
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
  if (task.submission) {
    lines.push('Submission:');
    if (task.submission.note) lines.push(`- Note: ${task.submission.note}`);
    if (task.submission.links.length > 0) {
      lines.push(...task.submission.links.map((link) => `- Link: ${link}`));
    }
  }
  if (task.comments.length > 0) {
    lines.push(
      'Comments:',
      ...task.comments.map((comment) => `- ${comment.author}: ${comment.body}`),
    );
  }
  return lines.join('\n');
}

/** Formats one upcoming event summary as a single human-readable bullet line. */
export function formatEventLine(event: ConnectorUpcomingEvent): string {
  const signup = event.signup ? `your sign-up: ${event.signup}` : 'not signed up';
  return `- ${event.title} (${event.startsAt}, ${event.location}; ${event.placesLeft} places left, ${signup})`;
}
