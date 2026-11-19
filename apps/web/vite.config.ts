import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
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

export default defineConfig({
  plugins: [react(), tailwindcss(), worker],
  server: { port: Number(new URL(appOrigin()).port), strictPort: true },
});
