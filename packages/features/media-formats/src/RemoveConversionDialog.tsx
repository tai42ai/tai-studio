/** The confirm of a conversion's removal, which says what the places of its pair do after it. */
import type { MediaConversion, MediaFormat } from '@tai42/api-client';
import { ConfirmDialog, useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import {
  type ConversionList,
  conversionsOf,
  defaultIn,
  pairLabel,
  samePair,
} from './conversion-pairs';
import { readAgainAfterConversionWrite } from './reads';

export interface RemoveConversionDialogProps {
  readonly list: ConversionList;
  readonly conversion: MediaConversion;
  readonly formats: readonly MediaFormat[];
  /** Every conversion the reader sees, of both lists. */
  readonly conversions: readonly MediaConversion[];
  /** Told once the conversion is removed and the list read again. */
  readonly onRemoved: () => void;
  readonly onFailed: (error: unknown) => void;
  readonly onClose: () => void;
}

/** What the removal changes for the pair, or `null` where its default stays. */
function consequence({
  list,
  conversion,
  formats,
  conversions,
}: Pick<RemoveConversionDialogProps, 'list' | 'conversion' | 'formats' | 'conversions'>):
  string | null {
  // The one declared first among the pair's others becomes the default.
  const [next] = conversionsOf(conversions, list)
    .filter((row) => samePair(row, conversion) && row.tool !== conversion.tool)
    .sort((a, b) => Date.parse(a.declared_at) - Date.parse(b.declared_at));
  if (next !== undefined) {
    return conversion.is_default ? `${next.tool} becomes the default.` : null;
  }
  const pair = pairLabel(formats, conversion);
  if (list === 'everyone') {
    return `Routes, agent templates and presets set to convert ${pair} will no longer do it, unless their owner has a conversion of their own.`;
  }
  const forEveryone = defaultIn(conversions, 'everyone', conversion);
  return forEveryone === undefined
    ? `Your routes, agent templates and presets set to convert ${pair} will no longer do it.`
    : `Your routes, agent templates and presets will use ${forEveryone.tool}, as for everyone.`;
}

export function RemoveConversionDialog({
  list,
  conversion,
  formats,
  conversions,
  onRemoved,
  onFailed,
  onClose,
}: RemoveConversionDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const { tool } = conversion;
  const removal = useMutation({
    mutationFn: () =>
      list === 'everyone'
        ? api.removeMediaConversion(conversion, tool)
        : api.removeMyMediaConversion(conversion, tool),
    onSuccess: async () => {
      await readAgainAfterConversionWrite(queryClient);
      onRemoved();
    },
    onError: onFailed,
  });
  const after = consequence({ list, conversion, formats, conversions });
  return (
    <ConfirmDialog
      title="Remove conversion"
      confirmLabel="Remove"
      pendingLabel="Removing"
      onConfirm={() => {
        removal.mutate();
      }}
      onClose={onClose}
      isPending={removal.isPending}
    >
      <p style={{ margin: 0 }}>{`Remove ${tool} for ${pairLabel(formats, conversion)}?`}</p>
      {after === null ? null : <p style={{ margin: 0 }}>{after}</p>}
    </ConfirmDialog>
  );
}
