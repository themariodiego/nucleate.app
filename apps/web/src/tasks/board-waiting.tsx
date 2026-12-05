import { text } from '../text';
import { waitingBlock as block } from '../ui/skeleton';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { can } from '@nucleate/shared';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';

const words = text.tasks;

export function BoardOpening({ failed = false }: { failed?: boolean }) {
  const { member } = useMe();
  const title = useTitleTakesKeyboard();
  return (
    <>
      <Card className="grid gap-24">
        <div className="grid gap-8">
          <h1 {...title} className="text-title sm:text-title-lg">
            {text.places.board.name}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
          {!failed && can(member, 'publish-tasks') && (
            <p aria-hidden className="text-body-sm">
              &nbsp;
            </p>
          )}
        </div>
        {failed ? (
          <NotLoaded
            announce
            says={text.load.checkConnection}
            retry={() => {
              location.reload();
            }}
          />
        ) : (
          <div aria-hidden className="lg:max-w-form">
            {block('h-control rounded-control')}
          </div>
        )}
      </Card>
      {!failed && (
        <Card aria-busy>
          <p role="status" className="sr-only">
            {text.load.waiting}
          </p>
          <div aria-hidden className="grid gap-24">
            <div className="grid grid-cols-2 gap-16 sm:flex">
              {[0, 1, 2].map((i) => (
                <div key={i} className="grid gap-8 sm:w-96">
                  {block('h-16 w-1/2 rounded-field')}
                  {block('h-control-dense rounded-field')}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-8 border-t border-line pt-24 lg:hidden">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-control-dense rounded-control bg-line" />
              ))}
            </div>
            <div className="grid gap-24 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="grid content-start gap-16 max-lg:not-first:hidden">
                  {block('h-24 w-1/2 rounded-field')}
                  {(i === 0 ? [0, 1, 2] : [0]).map((row) => (
                    <div
                      key={row}
                      className="grid min-h-control content-center gap-8 border-b border-line py-16"
                    >
                      {block('h-16 w-3/4 rounded-field')}
                      {block('h-16 w-1/3 rounded-field')}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}
    </>
  );
}
