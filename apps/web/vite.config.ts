import { readdirSync, readFileSync } from 'node:fs';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
// By its file, not by the package's name: Vite reads this configuration with Node, which is not handed the package's TypeScript.
import {
  fileHeaders,
  notIndexed,
  pageHeaders,
  pwaFileHeaders,
} from '../../packages/shared/src/headers';
import { brandDrawing } from '../../scripts/lib/brand-drawing.mjs';
import { hasSignInLinks, isForLocalOrPreview } from '../../scripts/lib/build-switches.mjs';
import { appOrigin } from '../../scripts/lib/local-settings.mjs';

// Local runs never call Cloudflare: no lookup of request metadata, no remote bindings.
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= 'false';

/**
 * Writes the headers of the app's pages and files into the build, as the `_headers` file that
 * Cloudflare reads beside them. The Worker is not asked for a page, so it cannot set them itself.
 *
 * A rule names addresses, not what answers at them, and any address that is no file's answers with
 * the page. So every address gets a page's headers, and the folder the build puts a page's files
 * in then takes a file's in their place: `! name` removes what the first rule set, and Cloudflare
 * reads the rules in this order. An address in that folder that is no file's is the one place
 * where the page would be answered under a file's headers; the app leads nobody there.
 *
 * The files that stand beside the page at addresses of their own, the icons, manifest and service
 * worker in `public`, take a file's (or their PWA-specific) headers too, each by its name or folder
 * wildcard: a single folder rule would not reach top-level files.
 */
const headersOfPages = (
  ofAPage: Record<string, string>,
  ofAFile: Record<string, string>,
  perAddress: Record<string, Record<string, string>>,
): Plugin => ({
  name: 'nucleate:headers-of-pages',
  applyToEnvironment: (environment) => environment.name === 'client',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? '').split('?', 1)[0] ?? '';
      const headers = perAddress[path];
      if (headers) {
        for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
      }
      next();
    });
  },
  generateBundle() {
    const set = (headers: Record<string, string>) =>
      Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`);
    const { build, publicDir } = this.environment.config;
    const publicAddresses = readdirSync(publicDir, { withFileTypes: true }).map((entry) =>
      entry.isDirectory() ? `/${entry.name}/*` : `/${entry.name}`,
    );
    const files = [`/${build.assetsDir}/*`, ...publicAddresses];
    const rules = [
      ['/*', ...set(ofAPage)],
      ...files.map((address) => {
        const headers = perAddress[address] ?? ofAFile;
        return [address, ...Object.keys(headers).map((name) => `  ! ${name}`), ...set(headers)];
      }),
    ];
    const source = rules.map((rule) => `${rule.join('\n')}\n`).join('\n');
    this.emitFile({ type: 'asset', fileName: '_headers', source });
  },
});

/**
 * In Vite dev, `/<chapter>/home` loads `home-page.tsx` dynamically as an unbundled multi-hop ESM
 * graph after `window.onload`. Adding it as a module script on Home HTML in dev only lets the
 * browser finish its ESM graph before `load`, without touching the production bundle.
 */
const preloadHomeInDev = (): Plugin => ({
  name: 'nucleate:preload-home-dev',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? '').split('?', 1)[0] ?? '';
      if (
        req.method !== 'GET' ||
        !/^\/[^/]+\/home$/.test(path) ||
        !(req.headers.accept ?? '').includes('text/html')
      ) {
        next();
        return;
      }
      const chunks: Buffer[] = [];
      const toBuffer = (chunk: unknown) =>
        chunk instanceof Uint8Array
          ? Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
          : Buffer.from(String(chunk));
      const originalWrite = res.write.bind(res);
      const originalEnd = res.end.bind(res);
      res.write = ((chunk: unknown, ...rest: unknown[]) => {
        if (chunk !== undefined && chunk !== null) chunks.push(toBuffer(chunk));
        const cb = rest.find((arg) => typeof arg === 'function') as (() => void) | undefined;
        cb?.();
        return true;
      }) as typeof res.write;
      res.end = ((chunk?: unknown, ...rest: unknown[]) => {
        if (typeof chunk !== 'function' && chunk !== undefined && chunk !== null) {
          chunks.push(toBuffer(chunk));
        }
        const cb = (
          typeof chunk === 'function' ? chunk : rest.find((arg) => typeof arg === 'function')
        ) as (() => void) | undefined;
        let body = Buffer.concat(chunks);
        const type = String(res.getHeader('content-type') ?? '');
        if (type.includes('text/html')) {
          const injected = body
            .toString('utf8')
            .replace(
              '</body>',
              '    <script type="module" src="/src/home-page.tsx"></script>\n  </body>',
            );
          body = Buffer.from(injected, 'utf8');
          if (res.hasHeader('content-length')) res.setHeader('content-length', body.length);
        }
        res.write = originalWrite;
        res.end = originalEnd;
        return cb ? originalEnd(body, cb) : originalEnd(body);
      }) as typeof res.end;
      next();
    });
  },
});

export default defineConfig(({ command, mode }) => {
  // The app carries the brand's logotype as its file is (apps/web/src/ui/logo.tsx). So the file is
  // read whole here, before anything is built or served: one that holds more than a brand drawing,
  // or that draws in white, stops the build with a message that names it. The preview is built and
  // deployed without a test being run, and this is what keeps such a file from reaching it.
  brandDrawing('Nucleate-Logotype-RGB-Positive.svg', 'black');
  // And the symbol, which the rail carries the same way (apps/web/src/ui/symbol.tsx).
  brandDrawing('Nucleate-Symbol-RGB-Positive.svg', 'black');

  // The Cloudflare environment the app is built for is read once, here, the way Cloudflare's plugin
  // reads it: from the process, or else from Vite's settings files for this mode. It is then handed
  // to the plugin through the process, which wins over any file. So the plugin and the build switch
  // below cannot take a build for two different environments.
  const { CLOUDFLARE_ENV: cloudflareEnv } = loadEnv(mode, process.cwd(), 'CLOUDFLARE_');
  if (cloudflareEnv !== undefined) process.env.CLOUDFLARE_ENV = cloudflareEnv;
  // Decided here, when the web app and the Worker are built, and not by the running app: where this
  // is false, the components page, the demo page and the Worker's demo routes are not in the build.
  const forLocalOrPreview = isForLocalOrPreview({ command, cloudflareEnv });
  const signInLinks = hasSignInLinks({ command, cloudflareEnv });
  // The local app: the dev server tells the Worker so, below.
  const isLocalApp = command === 'serve' && cloudflareEnv === undefined;

  const { version: appVersion = '0.1.0' } = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
  ) as { version?: string };

  return {
    plugins: [
      react(),
      tailwindcss(),
      preloadHomeInDev(),
      // One process serves the web app and the Worker on one address, the one in the local settings.
      // State lives beside the Worker's configuration, where the Wrangler commands also keep it.
      cloudflare({
        configPath: '../worker/wrangler.jsonc',
        persistState: { path: '../worker/.wrangler/state' },
        remoteBindings: false,
        // The Worker's configuration names no environment at its top level. The dev server says
        // `local` here, where no build and so no deploy can pick it up.
        ...(isLocalApp && { config: { vars: { ENVIRONMENT: 'local' } } }),
      }),
      headersOfPages(
        forLocalOrPreview ? { ...pageHeaders, ...notIndexed } : pageHeaders,
        fileHeaders,
        pwaFileHeaders,
      ),
    ],
    define: {
      __LOCAL_OR_PREVIEW__: forLocalOrPreview,
      // Sign-in by link and invitations answer in local dev, on the preview (via the demo inbox),
      // and in production (via live Resend email). A build for no named environment leaves both off.
      __SIGN_IN_LINKS__: signInLinks,
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                includeDependenciesRecursively: false,
                groups: [
                  {
                    name: 'vendor-react',
                    test: /node_modules\/(react|react-dom|scheduler|use-sync-external-store)\//,
                    priority: 30,
                  },
                  {
                    name: 'vendor-router',
                    test: /node_modules\/@tanstack\//,
                    priority: 25,
                  },
                  {
                    name: 'vendor-zod',
                    test: /node_modules\/zod\//,
                    priority: 22,
                  },
                  {
                    name: 'shell-core',
                    test: /(?:brand\/nucleate\/logo\/Nucleate-Logotype-RGB-Positive\.svg(?:\?.*)?$|apps\/web\/src\/(?:(?:api|live|text|home-screen|tab-member|use-tab-member|session-change)\.(?:ts|tsx)|demo-door\/demo-link\.tsx|text\/time-worked\.ts|pwa\/(?:boot|last-place|offline-shell)\.ts|notifications\/recipient-check\.ts|shell\/(?:chapter|places)\.(?:ts|tsx)|ui\/(?:card|skeleton|keyboard|logo|centred|toast|field|member-focus|title-link|member-changed|not-loaded|verified-panel|empty-state|button)\.(?:ts|tsx))$)/,
                    priority: 20,
                  },
                  {
                    name: 'route-shared',
                    test: /apps\/web\/src\/(?:use-comment-draft\.ts|xp\/award-line\.tsx|notifications\/(?:notifications-card|recipient-refused)\.tsx|ui\/(?:chip|icon|keyboard-place)\.(?:ts|tsx))$/,
                    priority: 10,
                  },
                ],
              },
            },
          },
        },
      },
    },
    server: { port: Number(new URL(appOrigin()).port), strictPort: true },
  };
});
