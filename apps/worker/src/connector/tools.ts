import { whoAmISchema, type WhoAmI } from '@nucleate/shared';
import { McpServer } from '@modelcontextprotocol/server';
import { chapterStore } from '../chapter/chapter-store';
import { chaptersOf } from '../directory/memberships';
import type { Approval } from './connector';

/**
 * Who the member of an approval is in its chapter, as the web app would be told at
 * `/api/c/:chapter/me`: the chapter is looked for among the member's own, and only then is that
 * one chapter's store asked. Nothing a client sends has a say in which chapter it is.
 */
async function whoIs(env: Env, { userId, chapterId }: Approval): Promise<WhoAmI | undefined> {
  const chapter = (await chaptersOf(env, userId)).find(({ id }) => id === chapterId);
  if (!chapter) return undefined;
  const member = await chapterStore(env, chapter.id).memberOf(userId);
  return member && { name: member.name, chapter: chapter.name };
}

/**
 * The connector's MCP server for one request, acting as the member whose approval the request's
 * token came from. Its tools are few and written for what a person wants, and each says of itself
 * whether it only reads (docs/ARCHITECTURE.md, section 8). So far there is one.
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
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      const me = await whoIs(env, approval);
      if (!me) {
        const text = 'This person is not in the chapter that nucleate.app was connected for.';
        return { isError: true, content: [{ type: 'text', text }] };
      }
      const text = `This is ${me.name}, of the chapter ${me.chapter}.`;
      return { content: [{ type: 'text', text }], structuredContent: me };
    },
  );
  return server;
}
