import { apiHeaders, notIndexed } from '@nucleate/shared';
import { Hono } from 'hono';
import { api } from './api/api';
import { demo } from './demo/demo';

export { ChapterStore } from './chapter/chapter-store';

const app = new Hono<{ Bindings: Env }>()
  // Every answer of the API, the refusals too. A page's headers are written when the app is built:
  // the Worker is not asked for a page (apps/web/vite.config.ts).
  .use('/api/*', async (c, next) => {
    await next();
    const headers = __LOCAL_OR_PREVIEW__ ? { ...apiHeaders, ...notIndexed } : apiHeaders;
    for (const [name, value] of Object.entries(headers)) c.header(name, value);
  })
  .get('/api/health', (c) => c.json({ app: 'nucleate.app' }))
  .route('/api', api);

// The demo routes are for the local app and the preview. Any other build sets the switch to false
// (see apps/web/vite.config.ts), and their code is then left out of the build altogether.
if (__LOCAL_OR_PREVIEW__) app.route('/api/demo', demo);

export default app;
