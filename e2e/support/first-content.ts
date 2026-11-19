import type { Page } from '@playwright/test';

/** The pictures in the first frame that showed a screen's words, and how many of them had arrived. */
export interface FirstContent {
  pictures: number;
  arrived: number;
}

// The page's window with a place for what was seen. Typed here, so the app's types never see it.
type Watched = Window & { firstContent?: FirstContent };

/**
 * Call before the page is opened; the function it returns answers once the page is up.
 *
 * A screen whose logo comes a frame, or on a slow line a second, after the words around it loads in
 * two steps. `naturalWidth` cannot tell: it only says the picture arrived in the end. So this looks
 * before every frame the page draws, and at the first one with words counts the pictures.
 */
export async function watchFirstContent(page: Page) {
  await page.addInitScript(() => {
    const look = () => {
      if (!document.documentElement.innerText.trim()) return void requestAnimationFrame(look);
      const pictures = Array.from(document.images);
      const arrived = pictures.filter((picture) => picture.complete && picture.naturalWidth > 0);
      (window as Watched).firstContent = { pictures: pictures.length, arrived: arrived.length };
    };
    requestAnimationFrame(look);
  });
  const seen = () => page.waitForFunction(() => (window as Watched).firstContent);
  return async () => (await seen()).jsonValue();
}
