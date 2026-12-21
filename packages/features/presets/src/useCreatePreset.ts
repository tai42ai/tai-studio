/**
 * The create-preset write: the create, then its overlay categorization tags, then the
 * caches it changes refreshed.
 */
import type { CreatePresetBody } from '@tai42/api-client';
import {
  invalidateBoundStateAttachments,
  isFeatureDisabled,
  toolMetaKey,
  toolsListKey,
  useApi,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { presetsListKey } from './keys';

/** A refused create of preset `name`. */
export interface PresetCreateFailure {
  readonly error: unknown;
  readonly name: string;
}

export function useCreatePreset({
  tags,
  onCreated,
  onFailed,
}: {
  readonly tags: string[];
  readonly onCreated: (name: string) => void;
  readonly onFailed: (failure: PresetCreateFailure) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreatePresetBody) => {
      const record = await api.createPreset(body);
      // Overlay categorization tags are NOT a create-body field — they live in the
      // tool_meta overlay, writable only once the preset's live tool exists. Sequenced
      // after the create so a failed tag write surfaces loudly through the create error
      // state; skipped when the author entered none (an empty merge-patch is rejected).
      // A store-off refusal (501 `tool-meta-not-configured`) is the ONE exception: the
      // preset was created and OFF is a state, not an error.
      if (tags.length > 0) {
        try {
          await api.upsertToolMeta(record.name, { tags });
        } catch (err) {
          if (!isFeatureDisabled(err)) throw err;
        }
      }
      return record;
    },
    onSuccess: (record, body) => {
      void queryClient.invalidateQueries({ queryKey: presetsListKey });
      void invalidateBoundStateAttachments(queryClient, body.state_binding ?? null);
      void queryClient.invalidateQueries({ queryKey: toolsListKey });
      // A create clears any stale overlay row under the name and files the tags.
      void queryClient.invalidateQueries({ queryKey: toolMetaKey });
      onCreated(record.name);
    },
    onError: (error, body) => {
      onFailed({ error, name: body.name });
    },
  });
}
