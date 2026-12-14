import type { McpServer } from '@modelcontextprotocol/server';
import { isHeld, isOnBoard, mentionsIn, mostHeld } from '@nucleate/shared';
import {
  claimTaskInputSchema,
  claimTaskOutputSchema,
  commentOnTaskInputSchema,
  commentOnTaskOutputSchema,
  submitTaskInputSchema,
  submitTaskOutputSchema,
  type ClaimTaskOutput,
  type CommentOnTaskOutput,
  type SubmitTaskOutput,
} from '@nucleate/shared/connector';
import { clock } from '../clock';
import type { Approval } from './connector';
import { hasScope, missingScope, notInChapter, openChapter } from './tools';

const writeAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const toolError = (text: string) => ({
  isError: true as const,
  content: [{ type: 'text' as const, text }],
});

/**
 * Registers the chapter-scoped task write tools (`claim_task`, `comment_on_task`, `submit_task`).
 * Every write tool previews without mutating unless `confirmed: true` is passed, resolves the
 * chapter strictly from `approval`, enforces all existing chapter store rules, and marks
 * persisted changes with `viaClaude: true`.
 */
export function registerWriteTools(server: McpServer, env: Env, approval: Approval): void {
  server.registerTool(
    'claim_task',
    {
      title: 'Claim an open task',
      description:
        'Claims an open task on the chapter’s board for the signed-in member. Call it first ' +
        'with confirmed omitted or false to preview what will change without modifying anything. ' +
        'Only call it again with confirmed set to true after the member explicitly agrees. ' +
        'Use it when the member asks to pick up or claim an open task.',
      inputSchema: claimTaskInputSchema,
      outputSchema: claimTaskOutputSchema,
      annotations: writeAnnotations,
    },
    async ({ taskId, confirmed = false }) => {
      if (!hasScope(approval, 'tasks:write')) return missingScope('tasks:write');
      const context = await openChapter(env, approval);
      if (!context) return notInChapter;
      const board = await context.store.tasksFor(approval.userId);
      if (!board) return notInChapter;
      const task = board.tasks.find((entry) => entry.id === taskId);
      if (!task || !isOnBoard(task.state)) {
        return toolError('That task was not found or is not on the board.');
      }
      if (task.state !== 'open') {
        return toolError('That task cannot be claimed because it is no longer open.');
      }
      const heldCount = board.tasks.filter(
        (entry) => isHeld(entry.state) && entry.holder?.id === context.member.id,
      ).length;
      if (heldCount >= mostHeld) {
        return toolError(
          `You already hold ${mostHeld} tasks. Finish or give back a task before claiming another.`,
        );
      }

      if (!confirmed) {
        const summary = `Claim “${task.title}” in ${context.chapter.name} as ${context.member.name} (marked as done through Claude).`;
        const data: ClaimTaskOutput = {
          status: 'preview',
          chapter: context.chapter.name,
          taskId: task.id,
          taskTitle: task.title,
          member: context.member.name,
          summary,
        };
        const text =
          `Preview (no changes made yet): ${summary}\n` +
          `Ask ${context.member.name} to confirm, then call claim_task again with confirmed: true.`;
        return { content: [{ type: 'text', text }], structuredContent: data };
      }

      const answer = await context.store.claimTask(
        approval.userId,
        task.id,
        clock.now(),
        undefined,
        true,
      );
      if (!answer || answer === 'member-changed') return notInChapter;
      if ('refused' in answer) {
        if (answer.refused === 'holdLimit') {
          return toolError(
            `You already hold ${mostHeld} tasks. Finish or give back a task before claiming another.`,
          );
        }
        if (answer.refused === 'gone') {
          return toolError('That task cannot be claimed because it is no longer open.');
        }
        return toolError('That task was not found or is not on the board.');
      }

      const summary = `Claimed “${answer.title}” in ${context.chapter.name} as ${context.member.name} (through Claude).`;
      const data: ClaimTaskOutput = {
        status: 'done',
        chapter: context.chapter.name,
        taskId: answer.id,
        taskTitle: answer.title,
        member: context.member.name,
        summary,
      };
      return { content: [{ type: 'text', text: `Done: ${summary}` }], structuredContent: data };
    },
  );

  server.registerTool(
    'comment_on_task',
    {
      title: 'Comment on a task',
      description:
        'Posts a comment on a task on the chapter’s board under the signed-in member’s name. ' +
        'Call it first with confirmed omitted or false to show the member the exact comment ' +
        'without posting anything. Only call it again with confirmed set to true after the ' +
        'member explicitly agrees. Use it when the member asks to add an update, question, or ' +
        'note on a board task.',
      inputSchema: commentOnTaskInputSchema,
      outputSchema: commentOnTaskOutputSchema,
      annotations: writeAnnotations,
    },
    async ({ taskId, body, confirmed = false }) => {
      if (!hasScope(approval, 'tasks:write')) return missingScope('tasks:write');
      const context = await openChapter(env, approval);
      if (!context) return notInChapter;
      const board = await context.store.tasksFor(approval.userId);
      if (!board) return notInChapter;
      const task = board.tasks.find((entry) => entry.id === taskId);
      if (!task || !isOnBoard(task.state)) {
        return toolError('That task was not found or is not on the board.');
      }

      const mentioned = mentionsIn(body);
      if (mentioned.length > 0) {
        const people = await context.store.peopleFor(approval.userId);
        if (!people) return notInChapter;
        const activeIds = new Set(
          people
            .filter((person) => person.status !== 'paused' && person.status !== 'removed')
            .map((person) => person.id),
        );
        if (!mentioned.every((id) => activeIds.has(id))) {
          return toolError('Somebody mentioned in that comment is not an active chapter member.');
        }
      }

      if (!confirmed) {
        const summary = `Post a comment on “${task.title}” in ${context.chapter.name} as ${context.member.name} (marked as done through Claude): “${body}”`;
        const data: CommentOnTaskOutput = {
          status: 'preview',
          chapter: context.chapter.name,
          taskId: task.id,
          taskTitle: task.title,
          member: context.member.name,
          body,
          commentId: null,
          summary,
        };
        const text =
          `Preview (no comment posted yet): ${summary}\n` +
          `Ask ${context.member.name} to confirm, then call comment_on_task again with confirmed: true.`;
        return { content: [{ type: 'text', text }], structuredContent: data };
      }

      const answer = await context.store.addComment(
        approval.userId,
        task.id,
        body,
        clock.now(),
        undefined,
        true,
      );
      if (!answer || answer === 'member-changed') return notInChapter;
      if ('refused' in answer) {
        if (answer.refused === 'noMember') {
          return toolError('Somebody mentioned in that comment is not an active chapter member.');
        }
        return toolError('That task was not found or is not on the board.');
      }

      const summary = `Posted a comment on “${task.title}” in ${context.chapter.name} as ${context.member.name} (through Claude).`;
      const data: CommentOnTaskOutput = {
        status: 'done',
        chapter: context.chapter.name,
        taskId: task.id,
        taskTitle: task.title,
        member: context.member.name,
        body: answer.body,
        commentId: answer.id,
        summary,
      };
      return { content: [{ type: 'text', text: `Done: ${summary}` }], structuredContent: data };
    },
  );

  server.registerTool(
    'submit_task',
    {
      title: 'Submit work for review',
      description:
        'Submits the signed-in member’s finished work on a task they hold for review, with a ' +
        'note explaining what was done and at least one web link as proof. Call it first with ' +
        'confirmed omitted or false to show the member what will be submitted without changing ' +
        'anything. Only call it again with confirmed set to true after the member explicitly ' +
        'agrees. Use it when the member asks to hand in or submit their work on a task.',
      inputSchema: submitTaskInputSchema,
      outputSchema: submitTaskOutputSchema,
      annotations: writeAnnotations,
    },
    async ({ taskId, note, links, confirmed = false }) => {
      if (!hasScope(approval, 'tasks:write')) return missingScope('tasks:write');
      const context = await openChapter(env, approval);
      if (!context) return notInChapter;
      const board = await context.store.tasksFor(approval.userId);
      if (!board) return notInChapter;
      const task = board.tasks.find((entry) => entry.id === taskId);
      if (!task || !isOnBoard(task.state)) {
        return toolError('That task was not found or is not on the board.');
      }
      if (task.holder?.id !== context.member.id) {
        return toolError('You can only submit a task that you currently hold.');
      }
      if (task.state !== 'in progress') {
        return toolError('That task cannot be submitted because it is not in progress.');
      }

      if (!confirmed) {
        const reviewer = task.reviewer?.name ?? null;
        const reviewerNote = reviewer ? ` for review by ${reviewer}` : ' for review';
        const summary = `Submit “${task.title}”${reviewerNote} in ${context.chapter.name} as ${context.member.name} (marked as done through Claude).`;
        const data: SubmitTaskOutput = {
          status: 'preview',
          chapter: context.chapter.name,
          taskId: task.id,
          taskTitle: task.title,
          member: context.member.name,
          note,
          links,
          reviewer,
          summary,
        };
        const text =
          `Preview (not submitted yet): ${summary}\n` +
          `Note: ${note}\n` +
          `Links:\n${links.map((link) => `- ${link}`).join('\n')}\n` +
          `Ask ${context.member.name} to confirm, then call submit_task again with confirmed: true.`;
        return { content: [{ type: 'text', text }], structuredContent: data };
      }

      const answer = await context.store.submitTask(
        approval.userId,
        task.id,
        { note, links },
        clock.now(),
        undefined,
        true,
      );
      if (answer === 'member-changed') return notInChapter;
      if (!answer) {
        return toolError('You can only submit a task that you currently hold.');
      }
      if ('refused' in answer) {
        if (answer.refused === 'moved') {
          return toolError('That task cannot be submitted because it is not in progress.');
        }
        return toolError('That task was not found or is not on the board.');
      }

      const reviewer = answer.reviewer?.name ?? null;
      const summary = `Submitted “${answer.title}” for review in ${context.chapter.name} as ${context.member.name} (through Claude).`;
      const data: SubmitTaskOutput = {
        status: 'done',
        chapter: context.chapter.name,
        taskId: answer.id,
        taskTitle: answer.title,
        member: context.member.name,
        note,
        links,
        reviewer,
        summary,
      };
      return { content: [{ type: 'text', text: `Done: ${summary}` }], structuredContent: data };
    },
  );
}
