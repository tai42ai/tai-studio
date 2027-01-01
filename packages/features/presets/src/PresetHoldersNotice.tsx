/**
 * What still uses a preset, and the refusal of the act it blocks: the holders as links under
 * `lead`, then the refusal's message, its holders in the list alone.
 */
import {
  errorMessage,
  ErrorState,
  HolderPreview,
  type HolderPreviewState,
  useApi,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { refusalHeadline } from './usePresetHolders';

export function PresetHoldersNotice({
  name,
  state,
  lead,
  refusal,
  onNavigate,
}: {
  readonly name: string;
  readonly state: HolderPreviewState;
  readonly lead: string;
  /** The act's refusal; `null` while there is none. */
  readonly refusal: Error | null;
  readonly onNavigate: () => void;
}): ReactNode {
  const api = useApi();
  return (
    <>
      <HolderPreview
        state={state}
        lead={lead}
        label={`Holders of ${name}`}
        onNavigate={onNavigate}
      />
      {refusal === null ? null : (
        <ErrorState
          message={refusalHeadline(api.holdersFromError(refusal), errorMessage(refusal))}
        />
      )}
    </>
  );
}
