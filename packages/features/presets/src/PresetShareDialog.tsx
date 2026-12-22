/** The share dialog of a preset, over its share and unshare acts; a landed write reloads the preset and the list. */
import type { PresetDetail } from '@tai42/api-client';
import { RecordShareDialog, shareRefusalLine, useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { presetDetailKey, presetsListKey } from './keys';

export function PresetShareDialog({
  preset,
  onFailed,
  onClose,
}: {
  readonly preset: PresetDetail;
  /** Told every refused share and unshare. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      name={preset.name}
      sharedWith={preset.shared_with}
      share={(audience) => api.sharePreset(preset.name, { with: audience })}
      unshare={() => api.unsharePreset(preset.name)}
      onLanded={() =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: presetDetailKey(preset.name) }),
          queryClient.invalidateQueries({ queryKey: presetsListKey }),
        ])
      }
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `preset ${preset.name}`));
      }}
      onClose={onClose}
    />
  );
}
