import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

// Storage is fresh for every test file, so each file brings the directory's schema up first.
await applyD1Migrations(env.DIRECTORY, env.DIRECTORY_MIGRATIONS);
