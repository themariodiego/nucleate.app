import { Hono } from 'hono';
import { api } from './api/api';
import { demo } from './demo/demo';

export { ChapterStore } from './chapter/chapter-store';

export default new Hono<{ Bindings: Env }>()
  .get('/api/health', (c) => c.json({ app: 'nucleate.app' }))
  .route('/api/demo', demo)
  .route('/api', api);
