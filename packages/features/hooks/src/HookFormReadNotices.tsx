/**
 * The register form's notices for a failed opening side read: the form stays usable
 * without the read, so the failure is stated above the fields with what it costs; a
 * failed re-read keeps what was read and is said on the line above the form. A failed
 * hooks list costs overwrite detection, so it is said only where a name can be chosen; a
 * failed tool-declarations read costs the description search, so while the Tool picker
 * draws its search the notice says it matches tool names only; that notice stands under a
 * Tool target alone, the one the tool descriptions serve.
 */
import {
  errorMessage,
  type TargetChoice,
  TOOL_SEARCH_NAMES_ONLY_NOTE,
  toolSearchShown,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { TOOL_UNLISTED_LABEL } from './HookIdentityFields';
import type { HookFormData } from './useHookFormData';

const noticeStyle = { margin: 0, color: 'var(--tai-color-warn-text)' };

export function HookFormReadNotices({
  data,
  target,
  nameFixed,
}: {
  readonly data: Pick<HookFormData, 'hooksQuery' | 'toolsQuery' | 'toolTagsQuery'>;
  readonly target: TargetChoice;
  readonly nameFixed: boolean;
}): ReactNode {
  const { hooksQuery, toolsQuery, toolTagsQuery } = data;
  const searchShown = toolSearchShown({
    query: toolsQuery,
    value: target.target_name ?? '',
    unlistedLabel: TOOL_UNLISTED_LABEL,
  });
  return (
    <>
      {!nameFixed && hooksQuery.isLoadingError ? (
        <p role="alert" style={noticeStyle}>
          Could not load existing hooks: {errorMessage(hooksQuery.error)}. Overwrite detection is
          unavailable; a register still replaces any existing hook with the same name.
        </p>
      ) : null}
      {target.target_kind === 'tool' && toolTagsQuery.isLoadingError ? (
        <p role="alert" style={noticeStyle}>
          Could not load tool descriptions: {errorMessage(toolTagsQuery.error)}.
          {searchShown ? ` ${TOOL_SEARCH_NAMES_ONLY_NOTE}` : null}
        </p>
      ) : null}
    </>
  );
}
