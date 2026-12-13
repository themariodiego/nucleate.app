import { expect, type Frame } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';
import { misfits } from './support/measure';

// Story 12.1 (NA-75): Install the app (R26).
// Real devices (Windows, Mac, Android, iPhone) are verified during the 12.10 walk-through (A28);
// here Chromium proves the manifest, monochrome Nucleate PNG icons, active service worker,
// optional Profile install flow, standalone resume, and sign-out cleanup.
test.use({ serviceWorkers: 'allow' });

interface WebManifest {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string; purpose: string }[];
}

/** Reads width and height from a PNG IHDR chunk after verifying the 8-byte PNG signature. */
function pngDimensions(bytes: Buffer): [number, number] {
  expect(bytes.toString('latin1', 0, 8)).toBe('\x89PNG\r\n\x1a\n');
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

test(
  'AC1: I can install nucleate.app on Windows, Mac, Android and iPhone from the browser, with the Nucleate symbol as its icon',
  { tag: '@phone' },
  async ({ page, request, as }) => {
    await as('alpha.member1');
    await page.goto('/alpha/profile');

    const installHeading = page.getByRole('heading', { name: 'Install app', level: 2 });
    await expect(installHeading).toBeVisible();

    await test.step('Manifest, monochrome icons, and service worker are active', async () => {
      // index.html must keep its single app <script> tag (verified alongside NA-17).
      const headInfo = await page.evaluate(() => ({
        manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href'),
        appleIcon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'),
        appleIconSizes: document
          .querySelector('link[rel="apple-touch-icon"]')
          ?.getAttribute('sizes'),
        themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
        appleCapable: document
          .querySelector('meta[name="apple-mobile-web-app-capable"]')
          ?.getAttribute('content'),
        mobileCapable: document
          .querySelector('meta[name="mobile-web-app-capable"]')
          ?.getAttribute('content'),
        appleTitle: document
          .querySelector('meta[name="apple-mobile-web-app-title"]')
          ?.getAttribute('content'),
        appScripts: Array.from(document.querySelectorAll('script[src]'))
          .map((el) => el.getAttribute('src') ?? '')
          .filter((src) => !src.startsWith('/@')),
      }));
      expect(headInfo).toEqual({
        manifest: '/manifest.webmanifest',
        appleIcon: '/icons/apple-touch-icon-180.png',
        appleIconSizes: '180x180',
        themeColor: '#000000',
        appleCapable: 'yes',
        mobileCapable: 'yes',
        appleTitle: 'nucleate.app',
        appScripts: [expect.stringMatching(/^\/(src\/main\.tsx|assets\/.*\.js)$/)],
      });

      const manifestRes = await request.get('/manifest.webmanifest');
      expect(manifestRes.status()).toBe(200);
      expect(manifestRes.headers()['content-type']).toContain('application/manifest+json');
      expect(manifestRes.headers()['cache-control']).toContain('no-cache');

      const manifest = (await manifestRes.json()) as WebManifest;
      expect(manifest).toMatchObject({
        name: 'nucleate.app',
        short_name: 'nucleate.app',
        start_url: '/?source=pwa',
        scope: '/',
        display: 'standalone',
        background_color: '#F9FAFC',
        theme_color: '#000000',
      });
      expect(manifest.icons).toEqual([
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        {
          src: '/icons/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ]);

      const expectedIcons: readonly [string, number][] = [
        ['/icons/icon-192.png', 192],
        ['/icons/icon-512.png', 512],
        ['/icons/icon-maskable-512.png', 512],
        ['/icons/apple-touch-icon-180.png', 180],
      ];
      for (const [path, size] of expectedIcons) {
        const iconRes = await request.get(path);
        expect(iconRes.status(), path).toBe(200);
        expect(iconRes.headers()['content-type'], path).toBe('image/png');
        expect(pngDimensions(await iconRes.body()), path).toEqual([size, size]);
      }

      const swRes = await request.get('/sw.js');
      expect(swRes.status()).toBe(200);
      expect(swRes.headers()['cache-control']).toContain('no-cache');

      const swScriptUrl = await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        return registration.active?.scriptURL ?? '';
      });
      expect(swScriptUrl).toMatch(/\/sw\.js$/);

      await installHeading.scrollIntoViewIfNeeded();
      await expect(closeUp(installHeading)).toBeVisible();
    });

    await test.step('Profile lists calm install steps for Windows, Mac, Android and iPhone', async () => {
      const stepsHeading = page.getByRole('heading', {
        name: 'Install from your browser',
        level: 3,
      });
      await stepsHeading.scrollIntoViewIfNeeded();
      await expect(closeUp(stepsHeading)).toBeVisible();
      for (const platform of ['Windows', 'Mac', 'Android', 'iPhone']) {
        await expect(page.getByText(platform, { exact: true })).toBeVisible();
      }
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    });

    await test.step('A captured browser install prompt offers Install nucleate.app without nagging banners', async () => {
      const prevented = await page.evaluate(() => {
        const w = window as unknown as { __installPrompts?: number };
        w.__installPrompts = 0;
        const promptEvent = new Event('beforeinstallprompt', { cancelable: true });
        Object.defineProperties(promptEvent, {
          platforms: { value: ['web'] },
          prompt: {
            value: () => {
              w.__installPrompts = (w.__installPrompts ?? 0) + 1;
              return Promise.resolve();
            },
          },
          userChoice: { value: Promise.resolve({ outcome: 'accepted', platform: 'web' }) },
        });
        window.dispatchEvent(promptEvent);
        return promptEvent.defaultPrevented;
      });
      expect(prevented).toBe(true);

      const installButton = page.getByRole('button', { name: 'Install nucleate.app' });
      await installButton.scrollIntoViewIfNeeded();
      await expect(closeUp(installButton)).toBeVisible();
    });

    await test.step('Pressing Install nucleate.app triggers the browser prompt and confirms installation', async () => {
      await page.getByRole('button', { name: 'Install nucleate.app' }).click();
      const promptCalls = await page.evaluate(
        () => (window as unknown as { __installPrompts?: number }).__installPrompts ?? 0,
      );
      expect(promptCalls).toBe(1);

      const installedStatus = page.getByText('Installed on this device.');
      await installedStatus.scrollIntoViewIfNeeded();
      await expect(closeUp(installedStatus)).toBeVisible();

      // Platform instructions remain reachable for installing on other devices.
      await page.getByRole('button', { name: 'Other devices' }).click();
      await expect(page.getByText('iPhone', { exact: true })).toBeVisible();
      await expectNoAccessibilityViolations(page);
    });
  },
);

test(
  'AC2: Opened from its icon, the app has no browser bars and opens where I left it',
  { tag: '@phone' },
  async ({ page, as }) => {
    await as('alpha.member2');

    let taskPath = '';
    let taskTitle = '';

    await test.step('Opening a chapter task remembers where the member left off', async () => {
      await page.goto('/alpha/board');
      await expect(page.getByRole('heading', { name: 'Board', level: 1 })).toBeVisible();

      const firstTask = page.getByRole('main').getByRole('listitem').getByRole('link').first();
      await expect(firstTask).toBeVisible();
      taskTitle = (await firstTask.innerText()).trim();
      await firstTask.click();

      const heading = page.getByRole('heading', { name: taskTitle, level: 1 });
      await expect(heading).toBeVisible();
      const taskSummary = page.getByRole('group', { name: 'About this task' }).getByText(/\d+ XP/);
      await expect(closeUp(taskSummary)).toBeVisible();
      taskPath = new URL(page.url()).pathname;
      expect(taskPath).toMatch(/^\/alpha\/task\//);

      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('nucleate:last-place')))
        .toContain(taskPath);
    });

    await test.step('Reopening from the app icon in standalone mode opens directly at that task', async () => {
      await page.addInitScript(() => {
        const original = window.matchMedia.bind(window);
        window.matchMedia = (query: string) => {
          const real = original(query);
          if (query !== '(display-mode: standalone)') return real;
          return new Proxy(real, {
            get(target, prop, receiver) {
              if (prop === 'matches') return true;
              const value: unknown = Reflect.get(target, prop, receiver);
              return typeof value === 'function'
                ? (...args: unknown[]) =>
                    (value as (...a: unknown[]) => unknown).apply(target, args)
                : value;
            },
          });
        };
      });

      await page.goto('/?source=pwa');
      await expect(page).toHaveURL(taskPath);
      expect(
        await page.evaluate(() => window.matchMedia('(display-mode: standalone)').matches),
      ).toBe(true);
      const heading = page.getByRole('heading', { name: taskTitle, level: 1 });
      await expect(heading).toBeVisible();
      const taskSummary = page.getByRole('group', { name: 'About this task' }).getByText(/\d+ XP/);
      await expect(closeUp(taskSummary)).toBeVisible();

      // Launching `/` directly in standalone display mode (e.g. iOS Home Screen) also resumes.
      await page.goto('/');
      await expect(page).toHaveURL(taskPath);
      await expect(heading).toBeVisible();
    });

    await test.step('Another member in the same chapter opens Home', async () => {
      await as('alpha.member1');
      const visited: string[] = [];
      const onNav = (frame: Frame) => {
        if (frame === page.mainFrame() && frame.url().startsWith('http')) {
          visited.push(new URL(frame.url()).pathname);
        }
      };
      page.on('framenavigated', onNav);
      try {
        await page.goto('/?source=pwa');
        await expect(page).toHaveURL('/alpha/home');
      } finally {
        page.off('framenavigated', onNav);
      }
      expect(visited).not.toContain(taskPath);
      const homeHeading = page.getByRole('heading', { name: 'Home', level: 1 });
      await expect(closeUp(homeHeading)).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('nucleate:last-place') ?? ''))
        .not.toContain(taskPath);
    });

    await test.step('Signing out clears the saved place', async () => {
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('button', { name: 'Sign out' }).click();
      const signInHeading = page.getByRole('heading', { name: 'Sign in to your chapter' });
      await expect(signInHeading).toBeVisible();

      expect(await page.evaluate(() => localStorage.getItem('nucleate:last-place'))).toBeNull();

      await page.goto('/?source=pwa');
      await expect(closeUp(signInHeading)).toBeVisible();
      await expectNoAccessibilityViolations(page);
    });
  },
);
