import { words } from './words';

/**
 * The way from the sign-in screen to the demo page, on a line of its own under the screen's words.
 * In a build for the local app or the preview only. A link in a line of text is underlined; under
 * the pointer the underline goes, and a press turns it the colour of secondary text
 * (docs/DESIGN.md, section 4).
 */
export function DemoLink() {
  return (
    <a
      href="/demo"
      className="inline-flex h-control-dense items-center justify-self-start text-body-sm text-ink underline ease-brand hover:no-underline active:text-ink-soft motion-safe:transition-colors motion-safe:duration-fast"
    >
      {words.link}
    </a>
  );
}
