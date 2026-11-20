import { words } from './words';

/**
 * The way from the sign-in screen to the demo page, on a line of its own under the screen's words.
 * In a build for the local app or the preview only.
 */
export function DemoLink() {
  return (
    <a
      href="/demo"
      className="inline-flex h-control-dense items-center justify-self-start text-body-sm text-ink underline"
    >
      {words.link}
    </a>
  );
}
