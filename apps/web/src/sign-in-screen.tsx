import { text } from './text';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Field } from './ui/field';
import { Logo } from './ui/logo';
import { useToast } from './ui/toast';

/** Signing in arrives with story 2.1. Until then the form answers honestly and sends nothing. */
export function SignInScreen() {
  const showToast = useToast();

  return (
    // The space under the card is the room a toast takes: in a short window the card scrolls clear of it.
    <main className="flex min-h-dvh flex-col items-center justify-center gap-16 px-16 pb-96">
      <Logo />
      <Card className="w-full max-w-form">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            showToast({ message: text.signIn.nothingSent });
          }}
          className="grid gap-24"
        >
          <div className="grid gap-8">
            <h1 className="text-title sm:text-title-lg">{text.signIn.title}</h1>
            <p className="text-body-sm text-ink-soft">{text.signIn.notSwitchedOn}</p>
          </div>
          <Field label={text.signIn.email} type="email" name="email" autoComplete="email" />
          <Button type="submit">{text.signIn.send}</Button>
        </form>
      </Card>
    </main>
  );
}
