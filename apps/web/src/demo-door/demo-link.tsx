import { words } from './words';

/**
 * A link on a line of its own. A link in a line of text is underlined; under the pointer the
 * underline goes, and a press turns it the colour of secondary text (docs/DESIGN.md, section 4).
 */
function LineLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      className="inline-flex h-control-dense items-center justify-self-start text-body-sm text-ink underline ease-brand hover:no-underline active:text-ink-soft motion-safe:transition-colors motion-safe:duration-fast"
    >
      {children}
    </a>
  );
}

/**
 * The way from the sign-in screen to the demo page, under the screen's words. In a build for the
 * local app or the preview only.
 */
export const DemoLink = () => <LineLink href="/demo">{words.link}</LineLink>;

/** The way back from the demo page to the sign-in screen, for a visitor who is not here to try it. */
export const BackLink = () => <LineLink href="/">{words.back}</LineLink>;
