/**
 * The per-scope inline row for mapping a route onto a scope, with an optional
 * dynamic-pattern regex covering the route's subtree.
 */
import type { AddUrlToScopeBody } from '@tai42/api-client';
import { Button, Checkbox, Field, TextInput } from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, useState } from 'react';

const inlineFormStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 'var(--tai-space-2)',
  alignItems: 'flex-end',
  marginTop: 'var(--tai-space-3)',
};

/** Send one route's add, and tell the row how it ended. */
export type AddRoute = (
  body: AddUrlToScopeBody,
  ends: {
    readonly onSuccess: () => void;
    /** The server refused the pattern, in these words. */
    readonly onPatternRefused: (refusal: string) => void;
    readonly onSettled: () => void;
  },
) => void;

export function AddRouteRow({
  scopeId,
  disabled,
  onSubmitStart,
  onAdd,
}: {
  readonly scopeId: string;
  readonly disabled: boolean;
  /** A submit began, before the row's own checks. */
  readonly onSubmitStart: () => void;
  readonly onAdd: AddRoute;
}): ReactNode {
  const [url, setUrl] = useState('');
  const [usePattern, setUsePattern] = useState(false);
  const [pattern, setPattern] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [patternError, setPatternError] = useState<string | null>(null);
  /** This row's own add is in flight; `disabled` covers every write of the mapper. */
  const [adding, setAdding] = useState(false);

  const submit = (): void => {
    onSubmitStart();
    setPatternError(null);
    const trimmed = url.trim();
    if (!trimmed.startsWith('/')) {
      setError('A route path must start with "/".');
      return;
    }
    const body: AddUrlToScopeBody =
      usePattern && pattern.trim().length > 0
        ? { scope_id: scopeId, url: trimmed, pattern: pattern.trim() }
        : { scope_id: scopeId, url: trimmed };
    setAdding(true);
    setError(null);
    onAdd(body, {
      // A refused route stays in the row, to be corrected and sent again.
      onSuccess: () => {
        setUrl('');
        setPattern('');
        setUsePattern(false);
      },
      onPatternRefused: setPatternError,
      onSettled: () => {
        setAdding(false);
      },
    });
  };

  return (
    <div style={inlineFormStyle}>
      <Field label="Add route" error={error ?? undefined} style={{ flex: 1 }}>
        <TextInput
          aria-label={`Add route to ${scopeId}`}
          value={url}
          autoComplete="off"
          placeholder="/some/path"
          disabled={disabled}
          onChange={(event) => {
            setUrl(event.target.value);
            if (error !== null) setError(null);
          }}
        />
      </Field>
      <Checkbox
        label="Dynamic pattern"
        checked={usePattern}
        onCheckedChange={setUsePattern}
        disabled={disabled}
      />
      {usePattern ? (
        <Field label="Pattern (regex)" error={patternError ?? undefined} style={{ flex: 1 }}>
          <TextInput
            aria-label={`Pattern (regex) for route added to ${scopeId}`}
            value={pattern}
            autoComplete="off"
            disabled={disabled}
            onChange={(event) => {
              setPattern(event.target.value);
              setPatternError(null);
            }}
          />
        </Field>
      ) : null}
      <Button
        type="button"
        variant="primary"
        disabled={disabled}
        pending={adding}
        pendingLabel="Saving"
        onClick={submit}
      >
        Add route
      </Button>
    </div>
  );
}
