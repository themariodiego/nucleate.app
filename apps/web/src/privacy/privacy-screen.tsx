import { Link } from '@tanstack/react-router';
import { api, useAnswer } from '../api';
import { privacyPageWords as words } from '../text/privacy';
import { Card } from '../ui/card';
import { Logo } from '../ui/logo';
import { inSentence } from '../ui/title-link';

const backLink = `inline-flex min-h-control-dense min-w-control-dense w-fit max-w-full items-center py-8 text-body-sm wrap-anywhere ${inSentence}`;

/**
 * `/privacy`: plain-English explanation of what nucleate.app stores, where it is stored,
 * for how long, and how members exercise their data rights (story 12.4, AC4).
 * Accessible both signed-out and signed-in without requiring a session.
 */
export function PrivacyScreen() {
  const session = useAnswer(api.session);
  const firstChapter = session.state === 'ready' ? session.data.chapters[0] : undefined;
  return (
    <main className="flex min-h-dvh flex-col items-center gap-16 px-16 pb-96">
      <Logo />
      <div className="grid w-full max-w-reading grid-cols-1 gap-16">
        <Card className="grid grid-cols-1 justify-items-start gap-16">
          {firstChapter ? (
            <Link
              to="/$chapter/$place"
              params={{ chapter: firstChapter.slug, place: 'home' }}
              className={backLink}
            >
              {words.backToChapter(firstChapter.name)}
            </Link>
          ) : (
            <Link to="/" className={backLink}>
              {words.back}
            </Link>
          )}
          <div className="grid grid-cols-1 gap-8">
            <h1 className="w-fit text-title sm:text-title-lg">{words.title}</h1>
            <p className="leading-reading text-body text-ink-soft">{words.intro}</p>
          </div>
        </Card>
        {words.sections.map((section) => (
          <section key={section.id} aria-labelledby={`privacy-${section.id}`}>
            <Card className="grid grid-cols-1 gap-12">
              <h2 id={`privacy-${section.id}`} className="w-fit text-title-sm">
                {section.heading}
              </h2>
              <ul className="grid grid-cols-1 gap-12">
                {section.items.map((item) => (
                  <li key={item} className="leading-reading text-body text-ink">
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}
      </div>
    </main>
  );
}
