/** The share dialog of a preset, over its share and unshare acts; a landed write reloads the preset and the list. */
import type { PresetDetail } from '@tai42/api-client';
import { principalsQuery, RecordShareDialog, useApi } from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { presetDetailKey, presetsListKey } from './keys';

export function PresetShareDialog({
  preset,
  onClose,
}: {
  readonly preset: PresetDetail;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const principals = useQuery(principalsQuery(api));
  return (
    <RecordShareDialog
      name={preset.name}
      sharedWith={preset.shared_with}
      principals={principals}
      share={(audience) => api.shareRecord('preset', preset.name, audience)}
      unshare={() => api.unshareRecord('preset', preset.name)}
      onLanded={() =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: presetDetailKey(preset.name) }),
          queryClient.invalidateQueries({ queryKey: presetsListKey }),
        ])
      }
      onClose={onClose}
    />
  );
}
