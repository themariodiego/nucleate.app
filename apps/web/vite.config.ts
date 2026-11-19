import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { isForLocalOrPreview } from '../../scripts/lib/build-switches.mjs';
import { appOrigin } from '../../scripts/lib/local-settings.mjs';

// Local runs never call Cloudflare: no lookup of request metadata, no remote bindings.
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= 'false';

// One process serves the web app and the Worker on one address, the one in the local settings.
// State lives beside the Worker's configuration, where the Wrangler commands also keep it.
const worker = cloudflare({
  configPath: '../worker/wrangler.jsonc',
  persistState: { path: '../worker/.wrangler/state' },
  remoteBindings: false,
});

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(), worker],
  // Decided here, when the web app and the Worker are built, and not by the running app: where this
  // is false, the components page and the Worker's demo routes are not in the build.
  define: {
    __LOCAL_OR_PREVIEW__: isForLocalOrPreview({
      command,
      cloudflareEnv: process.env.CLOUDFLARE_ENV,
    }),
  },
  server: { port: Number(new URL(appOrigin()).port), strictPort: true },
}));
