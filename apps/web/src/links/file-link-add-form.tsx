import {
  classifyFileLink,
  defaultFileLinkTitle,
  fileLinkLimits,
  isSafeFileLink,
  type NewFileLink,
} from '@nucleate/shared/file-links';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { fileLinkWords as words } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import type { FileLinkMutationResult } from './file-links-api';
import { titleErrorOf, urlErrorOf } from './file-links-validation';
import { LinkKindBadge } from './link-icon';

/** Inline form for pasting a file URL, previewing its detected kind, and setting its editable title. */
export function FileLinkAddForm({
  onAttach,
  onCancel,
}: {
  onAttach: (draft: NewFileLink) => Promise<FileLinkMutationResult>;
  onCancel: () => void;
}) {
  const urlInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const lastFailedPayloadRef = useRef<{ url: string; title: string } | null>(null);

  const [draftClientId, setDraftClientId] = useState(() => crypto.randomUUID());
  const [urlValue, setUrlValue] = useState('');
  const [titleValue, setTitleValue] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [urlError, setUrlError] = useState<string>();
  const [titleError, setTitleError] = useState<string>();
  const [errorCount, setErrorCount] = useState(0);
  const [attaching, setAttaching] = useState(false);

  useEffect(() => {
    urlInputRef.current?.focus();
  }, []);

  const rotateClientIdAfterFailure = () => {
    if (!lastFailedPayloadRef.current) return;
    lastFailedPayloadRef.current = null;
    setDraftClientId(crypto.randomUUID());
  };

  const onUrlChange = (nextUrl: string) => {
    rotateClientIdAfterFailure();
    setUrlValue(nextUrl);
    if (urlError && isSafeFileLink(nextUrl)) setUrlError(undefined);
    if (!titleTouched) {
      const suggested = defaultFileLinkTitle(nextUrl);
      setTitleValue(suggested);
      if (suggested && titleError) setTitleError(undefined);
    }
  };

  const onTitleChange = (nextTitle: string) => {
    rotateClientIdAfterFailure();
    setTitleValue(nextTitle);
    setTitleTouched(nextTitle.trim().length > 0);
    if (titleError && !titleErrorOf(nextTitle)) setTitleError(undefined);
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (attaching) return;
    const trimmedUrl = urlValue.trim();
    const badUrl = urlErrorOf(trimmedUrl);
    const badTitle = titleErrorOf(titleValue);
    if (badUrl || badTitle) {
      setUrlError(badUrl);
      setTitleError(badTitle);
      setErrorCount((n) => n + 1);
      if (badUrl) urlInputRef.current?.focus();
      else titleInputRef.current?.focus();
      return;
    }

    const cleanTitle = titleValue.trim().replace(/\s+/g, ' ');
    let clientId = draftClientId;
    const prev = lastFailedPayloadRef.current;
    if (prev && (prev.url !== trimmedUrl || prev.title !== cleanTitle)) {
      clientId = crypto.randomUUID();
      setDraftClientId(clientId);
      lastFailedPayloadRef.current = null;
    }

    setAttaching(true);
    try {
      const result = await onAttach({ clientId, url: trimmedUrl, title: cleanTitle });
      if (result === 'ok') {
        onCancel();
      } else if (result === 'changed') {
        lastFailedPayloadRef.current = null;
        setDraftClientId(crypto.randomUUID());
      } else {
        lastFailedPayloadRef.current = { url: trimmedUrl, title: cleanTitle };
      }
    } finally {
      setAttaching(false);
    }
  };

  const previewKind = isSafeFileLink(urlValue) ? classifyFileLink(urlValue) : null;

  return (
    <form
      noValidate
      onSubmit={(e) => void handleSubmit(e)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
      className="grid w-full max-w-form grid-cols-1 gap-16 border-t border-line pt-16"
    >
      <Field
        ref={urlInputRef}
        type="text"
        inputMode="url"
        autoComplete="off"
        label={words.urlLabel}
        hint={words.urlHint}
        steady
        value={urlValue}
        maxLength={fileLinkLimits.url}
        error={urlError}
        errorNumber={errorCount}
        onChange={(e) => {
          onUrlChange(e.target.value);
        }}
      />
      {previewKind && (
        <div data-testid="link-kind-preview" className="w-fit max-w-form">
          <LinkKindBadge kind={previewKind} />
        </div>
      )}
      <Field
        ref={titleInputRef}
        type="text"
        label={words.titleLabel}
        hint={words.titleHint}
        value={titleValue}
        maxLength={fileLinkLimits.title}
        error={titleError}
        errorNumber={errorCount}
        onChange={(e) => {
          onTitleChange(e.target.value);
        }}
      />
      <div className="flex flex-wrap gap-8">
        <Button type="submit" variant="secondary" dense loading={attaching}>
          {words.attach}
        </Button>
        <Button type="button" variant="quiet" dense onClick={onCancel}>
          {words.cancel}
        </Button>
      </div>
    </form>
  );
}
