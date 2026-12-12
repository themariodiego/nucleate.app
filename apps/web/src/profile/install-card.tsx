import { useId, useState, useSyncExternalStore } from 'react';
import { getInstallSnapshot, promptInstall, subscribeInstallState } from '../pwa/install';
import { installAppWords as words } from '../text/install';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { useToast } from '../ui/toast';

/**
 * Calm, optional install card on `/<chapter>/profile` (story 12.1): uses a captured browser
 * install prompt when available, shows installed confirmation in standalone mode, and provides
 * concise steps for Windows, Mac, Android and iPhone without auto-popping banners.
 */
export function InstallCard() {
  const { canPrompt, installed } = useSyncExternalStore(subscribeInstallState, getInstallSnapshot);
  const [installing, setInstalling] = useState(false);
  const [showOtherSteps, setShowOtherSteps] = useState(false);
  const stepsId = useId();
  const showToast = useToast();

  const onInstall = () => {
    if (installing) return;
    setInstalling(true);
    void promptInstall()
      .then((outcome) => {
        if (outcome === 'accepted') showToast({ message: words.installedToast });
        else if (outcome === 'dismissed') showToast({ message: words.dismissedToast });
      })
      .finally(() => {
        setInstalling(false);
      });
  };

  const stepsVisible = (!installed && !canPrompt) || showOtherSteps;

  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h2 className="text-title-sm">{words.title}</h2>
        <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
      </div>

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
            {canPrompt && !installed && (
              <Button variant="secondary" dense wrapLabel loading={installing} onClick={onInstall}>
                {words.installButton}
              </Button>
            )}
            <Button
              variant="quiet"
              dense
              wrapLabel
              aria-expanded={showOtherSteps}
              aria-controls={stepsId}
              onClick={() => {
                setShowOtherSteps((open) => !open);
              }}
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
                <dd className="text-body-sm text-ink-soft">{platform.steps}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Card>
  );
}
