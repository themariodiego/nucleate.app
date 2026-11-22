import { apiHeaders, notIndexed } from '@nucleate/shared';
import { Hono } from 'hono';
import { except } from 'hono/combine';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { routePath } from 'hono/route';
import { api } from './api/api';
import { fromOwnPage } from './auth/own-page';
import { connector, connectorAddresses } from './connector/connector';
import { demo } from './demo/demo';
import { operator } from './operator/operator';
import { reportOf } from './report';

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
  // Whatever changes something is taken from a page of the app itself, before any route is
  // reached. The demo routes say for themselves who may ask: the door the same, and the rest the
  // holder of the seed token, which no browser carries. The operator's route is the second
  // exception, and the reverse of the rule: a command is not a page, so it takes the operator's
  // token from a request that names no page at all, and no cookie (operator/operator.ts).
  .use('/api/*', except(['/api/demo/*', '/api/operator/*'], fromOwnPage))
  .get('/api/health', (c) => c.json({ app: 'nucleate.app' }))
  .route('/api', api)
  .route('/api/operator', operator)
  // What went wrong is said to the log without a value of the request or the query in it, and to
  // the browser not at all.
  .onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    console.error(reportOf(error, `${c.req.method} ${routePath(c, -1)}`));
    return c.body(null, 500);
  });

// The Claude connector: a client is given `/mcp`, and finds the rest from there.
for (const address of connectorAddresses) {
  app.use(address, withItsHeaders);
  app.all(address, (c) => connector.fetch(c.req.raw, c.env, c.executionCtx));
}

// The demo routes are for the local app and the preview. Any other build sets the switch to false
// (see apps/web/vite.config.ts), and their code is then left out of the build altogether.
if (__LOCAL_OR_PREVIEW__) app.route('/api/demo', demo);

export default app;
