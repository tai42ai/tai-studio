/**
 * The editor's *Tools* section: `MultiToolPicker` over the tools the caller may list, and
 * an entry for a trailing-`*` pattern, kept as typed. An agent that follows the deployment
 * default shows it prechecked, with the line saying so; "every tool you may read" shows as
 * one chip, and adding a tool to it pins the agent to that tool. Under them, when a failed
 * call of any of these tools is made again.
 */
import type { AgentTemplateTools, RetryLevel } from '@tai42/api-client';
import {
  ActionButton,
  Button,
  CloseIcon,
  Field,
  isInputMethodKey,
  RetryField,
  TextInput,
  toolsListKey,
  useApi,
  useToolDisplayNames,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { EditorSection } from './EditorSection';
import { MultiToolPicker } from './MultiToolPicker';

export const DEFAULT_TOOLS_LINE = "Deployment default; change it to pin this agent's tools";

export interface AgentToolsSectionProps {
  readonly tools: AgentTemplateTools;
  readonly onChange: (tools: AgentTemplateTools) => void;
  /** The draft's tools are the deployment default the agent follows. */
  readonly followsDefault: boolean;
  readonly retry: RetryLevel | undefined;
  readonly onRetryChange: (retry: RetryLevel) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

function EveryReadableChip({
  onRemove,
  disabled,
}: {
  readonly onRemove: () => void;
  readonly disabled: boolean;
}): ReactNode {
  return (
    <div className="tai-row">
      <span className="tai-chip tai-chip-static">
        <span>Every tool you may read</span>
        <ActionButton
          type="button"
          className="tai-icon-btn"
          aria-label="Remove every tool you may read"
          disabled={disabled}
          onClick={onRemove}
        >
          <CloseIcon />
        </ActionButton>
      </span>
    </div>
  );
}

function PatternEntry({
  onAdd,
  disabled,
}: {
  readonly onAdd: (pattern: string) => void;
  readonly disabled: boolean;
}): ReactNode {
  const [draft, setDraft] = useState('');
  const add = (): void => {
    const pattern = draft.trim();
    setDraft('');
    if (pattern !== '') onAdd(pattern);
  };
  return (
    <div className="tai-row" style={{ alignItems: 'flex-end' }}>
      <div style={{ flex: 1 }}>
        <Field label="Add a pattern" description="A name ending in *, such as docs_*">
          <TextInput
            className="tai-mono"
            value={draft}
            disabled={disabled}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || isInputMethodKey(event.nativeEvent)) return;
              event.preventDefault();
              add();
            }}
          />
        </Field>
      </div>
      <Button type="button" disabled={disabled} onClick={add}>
        Add pattern
      </Button>
    </div>
  );
}

export function AgentToolsSection({
  tools,
  onChange,
  followsDefault,
  retry,
  onRetryChange,
  error,
  disabled,
}: AgentToolsSectionProps): ReactNode {
  const api = useApi();
  const toolsQuery = useQuery({
    queryKey: toolsListKey,
    queryFn: ({ signal }) => api.listTools(signal),
  });
  const displayNames = useToolDisplayNames();
  const listed = typeof tools === 'string' ? [] : tools;
  const add = (entry: string): void => {
    if (!listed.includes(entry)) onChange([...listed, entry]);
  };

  return (
    <EditorSection id="agent-tools" title="Tools">
      <Field label="Tools" group error={error}>
        <div className="tai-stack tai-stack-2">
          {followsDefault ? <p className="tai-muted">{DEFAULT_TOOLS_LINE}</p> : null}
          {tools === 'all-readable' ? (
            <EveryReadableChip
              disabled={disabled}
              onRemove={() => {
                onChange([]);
              }}
            />
          ) : null}
          <MultiToolPicker
            query={toolsQuery}
            displayNames={displayNames}
            value={listed}
            onChange={onChange}
            disabled={disabled}
            idPrefix="agent-tools"
          />
          <PatternEntry onAdd={add} disabled={disabled} />
        </div>
      </Field>
      <RetryField value={retry} onChange={onRetryChange} disabled={disabled} />
    </EditorSection>
  );
}
