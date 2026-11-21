declare namespace Cloudflare {
  interface Env {
    /** Test-only binding from vitest.config.ts: the directory's migrations, read in Node. */
    DIRECTORY_MIGRATIONS: import('cloudflare:test').D1Migration[];
  }
}
