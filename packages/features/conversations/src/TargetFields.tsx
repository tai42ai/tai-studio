/**
 * A conversation target's fields: its kind (of the kinds the form offers) and the agent,
 * tool or session it names, picked from the deployment's own lists through the pickers,
 * which draw the read's loading, empty, refused and failed states and flag a stored value
 * the list does not hold. A kind change clears the name, so the name is only ever one the picker chose
 * for the current kind.
 */
import {
  AgentPicker,
  AppLink,
  errorMessage,
  Field,
  Select,
  TOOL_SEARCH_NAMES_ONLY_NOTE,
  ToolPicker,
  toolSearchShown,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { SessionTargetPicker } from './SessionTargetPicker';
import type { TargetPickers } from './use-target-pickers';

/** A kind of conversation target. */
export type TargetKind = 'agent' | 'tool' | 'session';

const KIND_LABEL: Record<TargetKind, string> = {
  agent: 'Agent',
  tool: 'Tool',
  session: 'Session',
};

/** The target's key on any form value that carries one. */
export interface TargetChoice {
  target_kind?: TargetKind;
  target_name?: string;
}

export interface TargetFieldsProps<T extends TargetChoice> {
  /** The form value (or sub-value) holding the target's kind and name. */
  readonly value: T;
  readonly onChange: (next: T) => void;
  /** The group's helper text. */
  readonly description: string;
  readonly kindError: string | undefined;
  readonly nameError: string | undefined;
  readonly pickers: TargetPickers;
  /** The target kinds the form offers, in their listed order. */
  readonly kinds: readonly TargetKind[];
}

const TOOL_UNLISTED_LABEL = 'not registered';

/**
 * The tool field's description: a failed opening read of the tools' declarations, and,
 * while the picker draws its search, that the search matches tool names only.
 */
function toolFieldDescription(pickers: TargetPickers, name: string): string | undefined {
  if (!pickers.toolTags.isLoadingError) return undefined;
  const failure = `Could not load tool descriptions: ${errorMessage(pickers.toolTags.error)}.`;
  return toolSearchShown({ query: pickers.tools, value: name, unlistedLabel: TOOL_UNLISTED_LABEL })
    ? `${failure} ${TOOL_SEARCH_NAMES_ONLY_NOTE}`
    : failure;
}

export function TargetFields<T extends TargetChoice>({
  value,
  onChange,
  description,
  kindError,
  nameError,
  pickers,
  kinds,
}: TargetFieldsProps<T>): ReactNode {
  // The opening failure is the tool field's description; a failed re-read is the host's line.
  useRegisterRefreshableRead(pickers.toolTags);
  const kind = value.target_kind;
  const name = value.target_name ?? '';
  const setName = (next: string): void => {
    onChange({ ...value, target_name: next });
  };
  return (
    <Field group label="Target" description={description}>
      <Field label="Target kind" error={kindError}>
        <Select
          value={kind ?? ''}
          placeholder="Select a target kind"
          options={kinds.map((offered) => ({ value: offered, label: KIND_LABEL[offered] }))}
          onValueChange={(next) => {
            const picked = kinds.find((offered) => offered === next);
            if (picked === undefined) return;
            const { target_name: _cleared, ...rest } = value;
            onChange({ ...rest, target_kind: picked } as T);
          }}
        />
      </Field>
      {kind === 'agent' ? (
        <AgentPicker
          query={pickers.agents}
          value={name}
          onValueChange={setName}
          error={nameError}
        />
      ) : null}
      {kind === 'tool' ? (
        <ToolPicker
          query={pickers.tools}
          value={name}
          onChange={setName}
          label="Tool"
          unlistedLabel={TOOL_UNLISTED_LABEL}
          displayNames={pickers.toolDisplayNames}
          toolDescriptions={pickers.toolDescriptions}
          description={toolFieldDescription(pickers, name)}
          error={nameError}
          emptyNote="No tools are registered on this deployment."
          emptyAction={
            <AppLink to="marketplace" className="tai-link">
              Browse plugins
            </AppLink>
          }
        />
      ) : null}
      {kind === 'session' ? (
        <SessionTargetPicker value={name} onValueChange={setName} error={nameError} />
      ) : null}
    </Field>
  );
}
