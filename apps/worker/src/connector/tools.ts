import { McpServer } from '@modelcontextprotocol/server';
import { whoAmISchema, type ConnectorScope, type WhoAmI } from '@nucleate/shared';
import { chapterStore } from '../chapter/doors';
import { chaptersOf } from '../directory/memberships';
import type { Approval } from './connector';
import { registerReadTools } from './read-tools';
import { registerWriteTools } from './write-tools';

export const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

export const notInChapter = {
  isError: true as const,
  content: [
    {
      type: 'text' as const,
      text: 'This person is not in the chapter that nucleate.app was connected for.',
    },
  ],
};

const missingScopeText: Record<ConnectorScope, string> = {
  identity:
    'This connection does not have permission to see your name and chapter. Reconnect Claude in your profile settings to grant access.',
  'chapter:read':
    'This connection does not have permission to read chapter tasks, playbooks, or upcoming events. Reconnect Claude in your profile settings to grant chapter access.',
  'tasks:write':
    'This connection does not have permission to claim, comment on, or submit tasks. Reconnect Claude in your profile settings to grant task access.',
};

/** Whether an approval carries `required`. Legacy approvals without `scopes` hold `['identity']` only. */
export function hasScope(approval: Approval, required: ConnectorScope): boolean {
  return (approval.scopes ?? ['identity']).includes(required);
}

/** Plain-English refusal returned when a tool is invoked without its required OAuth scope. */
export function missingScope(required: ConnectorScope) {
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: missingScopeText[required] }],
  };
}

/**
 * Resolves the chapter and active member strictly from the token's approval: first through the
 * directory's membership check, then inside that single chapter's store. Client input never
 * chooses a chapter.
 */
export async function openChapter(env: Env, { userId, chapterId }: Approval) {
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

/**
 * The connector's MCP server for one request, acting as the member whose approval the request's
 * token came from. Only tools covered by the grant's scopes are registered, and every handler
 * checks its required scope again as defense-in-depth (docs/ARCHITECTURE.md, section 8).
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

  if (hasScope(approval, 'identity')) {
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
        if (!hasScope(approval, 'identity')) return missingScope('identity');
        const me = await whoIs(env, approval);
        if (!me) return notInChapter;
        const text = `This is ${me.name}, of the chapter ${me.chapter}.`;
        return { content: [{ type: 'text', text }], structuredContent: me };
      },
    );
  }

  if (hasScope(approval, 'chapter:read')) {
    registerReadTools(server, env, approval);
  }

  if (hasScope(approval, 'tasks:write')) {
    registerWriteTools(server, env, approval);
  }

  return server;
}
