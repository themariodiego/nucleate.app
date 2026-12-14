import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App, startRouter } from './app';
import { loadBrandFont } from './brand-font';
import { initPwa } from './pwa/boot';
import { ToastProvider } from './ui/toast';

// The components page and the demo page are for the local app and the preview. Any other build
// sets the switch to false (see vite.config.ts), and their code is then left out of the build
// altogether.
const localOrPreviewOnly = __LOCAL_OR_PREVIEW__
  ? {
      '/components': lazy(() => import('./components-page/components-page')),
      '/demo': lazy(() => import('./demo-door/demo-door')),
      // The demo inbox is a part of the demo page, behind the same door.
      '/demo/inbox': lazy(() => import('./demo-door/demo-door')),
    }
  : {};
const LocalOrPreviewPage = Object.entries(localOrPreviewOnly).find(
  ([address]) => address === location.pathname,
)?.[1];

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element.');

loadBrandFont();
initPwa();
// A page the browser keeps when it is left, and shows again as it was, on Back after Sign out for
// one, asks everything anew: what it showed may be of a session that has ended since. It hides
// what it shows as it is kept, so that nothing of it is painted again before it is loaded anew.
addEventListener('pagehide', (event) => {
  if (event.persisted) document.body.hidden = true;
});
addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
if (!LocalOrPreviewPage) startRouter();
createRoot(root).render(
  <StrictMode>
    <ToastProvider>
      {LocalOrPreviewPage ? (
        // Nothing stands in while the page's code arrives: on the canvas, for a moment, is nothing.
        <Suspense>
          <LocalOrPreviewPage />
        </Suspense>
      ) : (
        <App />
      )}
    </ToastProvider>
  </StrictMode>,
);
