import { useId, useRef, useState, useSyncExternalStore } from 'react';
import { getInstallSnapshot, promptInstall, subscribeInstallState } from '../pwa/install';
import { installAppWords as words } from '../text/install';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { useToast } from '../ui/toast';

/**
 * Calm, optional install card on `/<chapter>/profile` (story 12.1): uses a captured browser
 * install prompt when available, shows installed confirmation in standalone mode, and provides
 * concise steps for Windows, Mac, Android and iPhone without auto-popping banners.
 */
export function InstallCard() {
  const { canPrompt, installed } = useSyncExternalStore(subscribeInstallState, getInstallSnapshot);
  const title = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const [installing, setInstalling] = useState(false);
  const [showOtherSteps, setShowOtherSteps] = useState(false);
  const stepsId = useId();
  const showToast = useToast();

  const onInstall = () => {
    if (busy.current) return;
    busy.current = true;
    setInstalling(true);
    void promptInstall()
      .then((outcome) => {
        if (outcome === 'accepted') showToast({ message: words.installedToast });
        else if (outcome === 'dismissed') showToast({ message: words.dismissedToast });
      })
      .finally(() => {
        busy.current = false;
        setInstalling(false);
      });
  };

  const onToggleSteps = () => {
    if (busy.current) return;
    setShowOtherSteps((open) => !open);
  };

  const showInstallButton = canPrompt && !installed;
  const stepsVisible = (!installed && !canPrompt) || showOtherSteps;

  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h2 ref={title} tabIndex={-1} className="text-title-sm">
          {words.title}
        </h2>
        <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
      </div>

      <KeyboardPlace elseTo={title}>
        <div className="grid grid-cols-1 gap-24">
          {(installed || canPrompt) && (
            <div className="grid grid-cols-1 justify-items-start gap-16">
              <div
                role="group"
                aria-label={words.statusLabel}
                className="grid w-fit max-w-form grid-cols-1 gap-4"
              >
                <p className="text-body">{installed ? words.installed : words.readyToInstall}</p>
                <p className="text-body-sm text-ink-soft">
                  {installed ? words.installedHint : words.readyHint}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-12">
                {showInstallButton && (
                  <Button
                    variant="secondary"
                    dense
                    wrapLabel
                    loading={installing}
                    {...oncePerGesture(onInstall)}
                  >
                    {words.installButton}
                  </Button>
                )}
                <Button
                  variant={showInstallButton ? 'quiet' : 'secondary'}
                  dense
                  wrapLabel
                  aria-expanded={showOtherSteps}
                  aria-controls={stepsId}
                  {...oncePerGesture(onToggleSteps)}
                >
                  {showOtherSteps ? words.hideSteps : words.showSteps}
                </Button>
              </div>
            </div>
          )}

          {stepsVisible && (
            <div
              id={stepsId}
              className={
                installed || canPrompt
                  ? 'grid grid-cols-1 gap-16 border-t border-line pt-16'
                  : 'grid grid-cols-1 gap-16'
              }
            >
              <h3 className="text-body">{words.stepsHeading}</h3>
              <dl className="grid grid-cols-1 gap-12">
                {words.platforms.map((platform) => (
                  <div key={platform.name} className="grid grid-cols-1 gap-4">
                    <dt className="text-body-sm">{platform.name}</dt>
                    <dd className="text-body-sm leading-reading text-ink-soft">{platform.steps}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </KeyboardPlace>
    </Card>
  );
}
