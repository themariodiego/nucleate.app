import { Hono } from 'hono';
import { api } from './api/api';
import { demo } from './demo/demo';

export { ChapterStore } from './chapter/chapter-store';

const app = new Hono<{ Bindings: Env }>()
  .get('/api/health', (c) => c.json({ app: 'nucleate.app' }))
  .route('/api', api);

// The demo routes are for the local app and the preview. Any other build sets the switch to false
// (see apps/web/vite.config.ts), and their code is then left out of the build altogether.
if (__LOCAL_OR_PREVIEW__) app.route('/api/demo', demo);

export default app;
