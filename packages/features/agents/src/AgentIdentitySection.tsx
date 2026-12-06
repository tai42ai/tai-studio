/**
 * The editor's *Identity* section: the agent's name — set once, at its creation — and its
 * kind, a select over the installed kinds that names each by its description.
 */
import type { AgentKind } from '@tai42/api-client';
import { errorMessage, ErrorState, Field, Select, TextInput } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { useAgentKinds } from './agent-reads';
import { EditorSection } from './EditorSection';

export interface AgentIdentitySectionProps {
  readonly name: string;
  /** The name is editable on a new agent only. */
  readonly isNew: boolean;
  readonly onNameChange: (name: string) => void;
  readonly kind: string;
  readonly onKindChange: (kind: string) => void;
  readonly nameError: string | undefined;
  readonly kindError: string | undefined;
  readonly disabled: boolean;
}

function kindOptions(kinds: readonly AgentKind[], stored: string) {
  const options = kinds.map((kind) => ({
    value: kind.name,
    label: kind.description === '' ? kind.name : `${kind.name} — ${kind.description}`,
  }));
  // A stored kind no longer installed stays visible, so the select never reads blank.
  if (stored !== '' && !kinds.some((kind) => kind.name === stored)) {
    options.unshift({ value: stored, label: `${stored} (not installed)` });
  }
  return options;
}

/** Whether the section draws the kind's select: a failed kinds read is drawn in its place. */
export function showsKindControl(kinds: { readonly isError: boolean }): boolean {
  return !kinds.isError;
}

function KindField({
  kind,
  onKindChange,
  kindError,
  disabled,
}: Pick<AgentIdentitySectionProps, 'kind' | 'onKindChange' | 'kindError' | 'disabled'>): ReactNode {
  const kinds = useAgentKinds();
  if (!showsKindControl(kinds)) {
    return (
      <ErrorState
        message={`Agent kinds could not be loaded: ${errorMessage(kinds.error)}`}
        onRetry={() => void kinds.refetch()}
      />
    );
  }
  return (
    <Field label="Kind" error={kindError}>
      <Select
        value={kinds.isPending || kind === '' ? undefined : kind}
        placeholder={kinds.isPending ? 'Loading kinds…' : 'Select a kind'}
        disabled={disabled || kinds.isPending}
        onValueChange={onKindChange}
        options={kindOptions(kinds.data?.items ?? [], kind)}
      />
    </Field>
  );
}

export function AgentIdentitySection({
  name,
  isNew,
  onNameChange,
  kind,
  onKindChange,
  nameError,
  kindError,
  disabled,
}: AgentIdentitySectionProps): ReactNode {
  return (
    <EditorSection id="agent-identity" title="Identity">
      <Field label="Name" error={nameError}>
        <TextInput
          value={name}
          readOnly={!isNew}
          disabled={disabled}
          className="tai-mono"
          onChange={(event) => {
            onNameChange(event.target.value);
          }}
        />
      </Field>
      <KindField
        kind={kind}
        onKindChange={onKindChange}
        kindError={kindError}
        disabled={disabled}
      />
    </EditorSection>
  );
}
