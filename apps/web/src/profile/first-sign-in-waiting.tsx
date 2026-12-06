import type { Me } from '@nucleate/shared';
import { text } from '../text';
import { Card } from '../ui/card';
import { Page } from '../ui/page';
import { Bar } from '../ui/skeleton';

export function WelcomeDetails({ chapter, member }: Me) {
  return (
    <>
      <p className="text-body break-words">
        {text.home.signedInAs(member.email, text.role[member.role], chapter.name)}
      </p>
      {member.registrationReference && (
        <p className="text-body-sm wrap-anywhere text-ink-soft">
          {text.people.registration(member.registrationReference)}
        </p>
      )}
      <p className="text-body-sm text-ink-soft">{text.profile.whoYouAre(chapter.name)}</p>
    </>
  );
}

export function FirstSignInWaiting({ chapter }: Partial<Pick<Me, 'chapter'>>) {
  return (
    <Page busy>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 className="text-title break-words sm:text-title-lg">
            {text.profile.welcome(chapter?.name)}
          </h1>
          <div aria-hidden className="grid gap-8">
            <Bar>{text.load.waiting}</Bar>
            <Bar>{text.profile.name}</Bar>
          </div>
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
