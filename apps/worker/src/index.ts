import { apiHeaders, notIndexed } from '@nucleate/shared';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { api } from './api/api';
import { connector, connectorAddresses } from './connector/connector';
import { demo } from './demo/demo';

export { ChapterStore } from './chapter/chapter-store';

// Every answer of the Worker, the refusals too: the API's, and the connector's. A page's headers
// are written when the app is built: the Worker is not asked for a page (apps/web/vite.config.ts).
const withItsHeaders = createMiddleware(async (c, next) => {
  await next();
  const headers = __LOCAL_OR_PREVIEW__ ? { ...apiHeaders, ...notIndexed } : apiHeaders;
  for (const [name, value] of Object.entries(headers)) c.header(name, value);
});

const app = new Hono<{ Bindings: Env }>()
  .use('/api/*', withItsHeaders)
  .get('/api/health', (c) => c.json({ app: 'nucleate.app' }))
  .route('/api', api);

// The Claude connector: a client is given `/mcp`, and finds the rest from there.
for (const address of connectorAddresses) {
  app.use(address, withItsHeaders);
  app.all(address, (c) => connector.fetch(c.req.raw, c.env, c.executionCtx));
}

// The demo routes are for the local app and the preview. Any other build sets the switch to false
// (see apps/web/vite.config.ts), and their code is then left out of the build altogether.
if (__LOCAL_OR_PREVIEW__) app.route('/api/demo', demo);

export default app;
