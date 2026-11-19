import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { loadBrandFont } from './brand-font';
import { SignInScreen } from './sign-in-screen';
import { ToastProvider } from './ui/toast';

// The components page is for the local app and the preview. Any other build sets the switch to
// false (see vite.config.ts), and the page's code is then left out of the build altogether.
const ComponentsPage = __COMPONENTS_PAGE__
  ? lazy(() => import('./components-page/components-page'))
  : null;
const showsComponents = ComponentsPage !== null && location.pathname === '/components';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element.');

loadBrandFont();
createRoot(root).render(
  <StrictMode>
    <ToastProvider>
      {showsComponents ? (
        // Nothing stands in while the page's code arrives: on the canvas, for a moment, is nothing.
        <Suspense>
          <ComponentsPage />
        </Suspense>
      ) : (
        <SignInScreen />
      )}
    </ToastProvider>
  </StrictMode>,
);
