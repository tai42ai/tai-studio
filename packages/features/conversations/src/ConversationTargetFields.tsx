/**
 * A conversation target's fields: the SDK's `TargetFields` over the kinds the form offers,
 * its tool picker listing every registered tool by its display name and declared
 * description, and the session picker's line for a route.
 */
import {
  AppLink,
  errorMessage,
  type TargetChoice,
  TargetFields,
  type TargetKind,
  TOOL_SEARCH_NAMES_ONLY_NOTE,
  toolSearchShown,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { TargetPickers } from './use-target-pickers';

export interface ConversationTargetFieldsProps<T extends TargetChoice> {
  /** The form value (or sub-value) holding the target's kind and name. */
  readonly value: T;
  readonly onChange: (next: T) => void;
  /** The group's helper text. */
  readonly description: string;
  readonly kindError: string | undefined;
  readonly nameError: string | undefined;
  readonly pickers: TargetPickers;
  /** Whether the record calls its tool target, and so carries a retry choice. */
  readonly offersRetry?: boolean;
  /** The target kinds the form offers, in their listed order. */
  readonly kinds: readonly TargetKind[];
}

const TOOL_UNLISTED_LABEL = 'not registered';

const SESSION_LINE =
  'Messages on this route reach this session; each reply goes back to whoever sent the message.';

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

export function ConversationTargetFields<T extends TargetChoice>({
  value,
  onChange,
  description,
  kindError,
  nameError,
  pickers,
  offersRetry = false,
  kinds,
}: ConversationTargetFieldsProps<T>): ReactNode {
  // The opening failure is the tool field's description; a failed re-read is the host's line.
  useRegisterRefreshableRead(pickers.toolTags);
  const toolDescription = toolFieldDescription(pickers, value.target_name ?? '');
  return (
    <TargetFields
      value={value}
      onChange={onChange}
      kinds={kinds}
      description={description}
      kindError={kindError}
      nameError={nameError}
      offersRetry={offersRetry}
      tool={{
        query: pickers.tools,
        unlistedLabel: TOOL_UNLISTED_LABEL,
        displayNames: pickers.toolDisplayNames,
        toolDescriptions: pickers.toolDescriptions,
        ...(toolDescription !== undefined ? { description: toolDescription } : {}),
        emptyNote: 'No tools are registered on this deployment.',
        emptyAction: (
          <AppLink to="marketplace" className="tai-link">
            Browse plugins
          </AppLink>
        ),
      }}
      agents={pickers.agents}
      sessions={pickers.sessions}
      sessionLine={SESSION_LINE}
    />
  );
}
