import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';
import { Field } from './ui/field';
import { useToast } from './ui/toast';

/**
 * Signing in arrives with story 2.1. Until then the form answers honestly and sends nothing.
 *
 * `waiting` is the moment before it is known whether anyone is signed in. The screen then holds its
 * place without showing itself: the logo, and its card with nothing in it yet. So nothing moves
 * when the answer comes, and nobody is shown a form that may not be theirs to fill in.
 */
export function SignInScreen({ waiting = false }: { waiting?: boolean }) {
  const showToast = useToast();

  return (
    <Centred busy={waiting}>
      <form
        noValidate
        inert={waiting}
        onSubmit={(event) => {
          event.preventDefault();
          showToast({ message: text.signIn.nothingSent });
        }}
        className={`grid gap-24 ${waiting ? 'invisible' : ''}`}
      >
        <div className="grid gap-8">
          <h1 className="text-title sm:text-title-lg">{text.signIn.title}</h1>
          <p className="text-body-sm text-ink-soft">{text.signIn.notSwitchedOn}</p>
        </div>
        <Field label={text.signIn.email} type="email" name="email" autoComplete="email" />
        <Button type="submit">{text.signIn.send}</Button>
      </form>
    </Centred>
  );
}
