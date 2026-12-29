/**
 * The create-preset write: the create, then its overlay categorization tags, then the
 * caches it changes refreshed. A tag write that fails leaves the preset created: the
 * dialog closes and the failure is told as the tags' own, never as a failed create.
 */
import type { CreatePresetBody, PresetRecord } from '@tai42/api-client';
import {
  invalidateBoundStateAttachments,
  isFeatureDisabled,
  toolMetaKey,
  toolsListKey,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { presetsListKey } from './keys';

/** The created preset, and the refusal of its tag write where that one failed. */
export interface CreatedPreset {
  readonly record: PresetRecord;
  readonly tagsRefusal: { readonly error: unknown } | null;
}

export function useCreatePreset({
  tags,
  onClose,
  onCreated,
  onFailed,
}: {
  readonly tags: string[];
  readonly onClose: () => void;
  readonly onCreated: (name: string) => void;
  /** Told every refusal of the write, and one of the tag write after it. */
  readonly onFailed: WriteLineEnds['failed'];
}) {
  const api = useApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: CreatePresetBody): Promise<CreatedPreset> => {
      const record = await api.createPreset(body);
      // Overlay categorization tags are NOT a create-body field — they live in the
      // tool_meta overlay, writable only once the preset's live tool exists. Skipped when
      // the author entered none (an empty merge-patch is rejected). A store-off refusal
      // (501 `tool-meta-not-configured`) is not told: OFF is a state, not an error.
      if (tags.length > 0) {
        try {
          await api.upsertToolMeta(record.name, { tags });
        } catch (err) {
          if (!isFeatureDisabled(err)) return { record, tagsRefusal: { error: err } };
        }
      }
      return { record, tagsRefusal: null };
    },
    onSuccess: ({ record, tagsRefusal }, body) => {
      void queryClient.invalidateQueries({ queryKey: presetsListKey });
      void invalidateBoundStateAttachments(queryClient, body.state_binding ?? null);
      void queryClient.invalidateQueries({ queryKey: toolsListKey });
      // A create clears any stale overlay row under the name and files the tags.
      void queryClient.invalidateQueries({ queryKey: toolMetaKey });
      if (tagsRefusal === null) {
        onCreated(record.name);
        return;
      }
      // Closed first: a refusal is said on the page once its dialog is gone.
      onClose();
      onFailed({
        error: tagsRefusal.error,
        scope: 'save preset tags',
        about: `save the tags of preset ${record.name}, which was created`,
      });
    },
    onError: (error, body) => {
      onFailed({ error, scope: 'create preset', about: `create preset ${body.name}` });
    },
  });
}
