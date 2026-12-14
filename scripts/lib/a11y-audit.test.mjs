import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  auditStaticAccessibility,
  collectWebSources,
  compareRouteCoverage,
} from './a11y-audit.mjs';

const appSource = readFileSync(new URL('../../apps/web/src/app.tsx', import.meta.url), 'utf8');
const navigationSource = readFileSync(
  new URL('../../apps/web/src/shell/navigation.tsx', import.meta.url),
  'utf8',
);
const shellSource = readFileSync(
  new URL('../../apps/web/src/shell/chapter-shell.tsx', import.meta.url),
  'utf8',
);
const chapterRouteSource = readFileSync(
  new URL('../../apps/web/src/shell/chapter-route.tsx', import.meta.url),
  'utf8',
);
const specSource = readFileSync(new URL('../../e2e/na-80.spec.ts', import.meta.url), 'utf8');
const webSrcDir = fileURLToPath(new URL('../../apps/web/src', import.meta.url));

describe('Accessibility route inventory and static WCAG hygiene (NA-80 AC1)', () => {
  it('covers every single route registered in apps/web/src/app.tsx inside e2e/na-80.spec.ts', () => {
    const { appRoutes, missing, extra } = compareRouteCoverage(
      appSource,
      navigationSource,
      specSource,
    );
    expect(appRoutes.length).toBeGreaterThanOrEqual(50);
    expect(missing, 'Routes in app.tsx missing from e2e/na-80.spec.ts').toEqual([]);
    expect(extra, 'Stale routes in e2e/na-80.spec.ts not found in app.tsx').toEqual([]);
  });

  it('provides a skip-to-main-content link wired to the main landmark in the chapter shell', () => {
    expect(shellSource).toContain('href="#main-content"');
    expect(shellSource).toContain('text.shell.skipToMain');
    expect(chapterRouteSource).toContain('id="main-content"');
  });

  it('passes static accessibility hygiene across all apps/web/src/ TSX components', () => {
    const files = collectWebSources(webSrcDir, /\.tsx$/);
    expect(files.length).toBeGreaterThan(50);
    const findings = auditStaticAccessibility(files);

    expect(findings.nonInteractiveClicks, 'Non-interactive elements with onClick').toEqual([]);
    expect(findings.positiveTabIndex, 'Positive tabIndex values').toEqual([]);
    expect(findings.imagesMissingAlt, 'Images missing alt attribute').toEqual([]);
    expect(findings.unlabelledSvgs, 'Raw SVGs missing aria-hidden/label').toEqual([]);
    expect(findings.lowContrastLightText, 'Low-contrast brand colour text tokens').toEqual([]);
  });
});
