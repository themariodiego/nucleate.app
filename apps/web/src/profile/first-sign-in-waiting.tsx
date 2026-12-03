import type { Me } from '@nucleate/shared';
import { text } from '../text';
import { Card } from '../ui/card';
import { Page } from '../ui/page';
import { Bar } from '../ui/skeleton';

export function FirstSignInWaiting({ chapter, member }: Me) {
  return (
    <Page busy>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 className="text-title break-words sm:text-title-lg">
            {text.profile.welcome(chapter.name)}
          </h1>
          <p className="text-body break-words">
            {text.home.signedInAs(member.email, text.role[member.role], chapter.name)}
          </p>
          <p className="text-body-sm text-ink-soft">{text.profile.whoYouAre(chapter.name)}</p>
        </div>
        <div aria-hidden className="grid gap-24">
          <div className="flex items-center gap-16">
            <span className="size-96 rounded-control bg-line" />
            <Bar>{text.profile.addPhoto}</Bar>
          </div>
          <Bar>{text.profile.name}</Bar>
          <div className="min-h-control rounded-field bg-line" />
          <Bar>{text.profile.line}</Bar>
          <div className="min-h-control rounded-field bg-line" />
        </div>
        <p role="status" className="sr-only">
          {text.load.waiting}
        </p>
      </Card>
    </Page>
  );
}
