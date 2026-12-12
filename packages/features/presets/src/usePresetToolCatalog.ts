/**
 * The create-preset base-picker's enrichment layer: the tool / preset / tag / overlay
 * / base-schema reads and the memos derived from them (grouping tags, declared badges
 * and descriptions, the base-exclusion list, the kwargs hint).
 * None is load-bearing, so an opening failure surfaces loudly (`enrichmentFailed`) but
 * keeps the form usable — never a silently ungrouped, unlabelled picker; a failed
 * re-read keeps what was read and is said on the form's line.
 *
 * The tag / overlay reads run unconditionally: the picker's grouping, labels and
 * operator-hidden filter come from them on the empty form, before any base is picked.
 * The base-schema read waits for a selected base (`hasBase`), which it needs by
 * construction, so the empty form never queries, nor errors on, it.
 */
import {
  hiddenToolNames,
  toolBadgesByName,
  toolDescriptionsByName,
  toolMetaKey,
  useApi,
  useToolDisplayNames,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { presetSchemaKey, presetsListKey, presetToolsKey, presetToolTagsKey } from './keys';
import { inputFieldNames } from './preset-body';

/** The base-picker's enrichment reads plus their derived maps. */
export type PresetToolCatalog = ReturnType<typeof usePresetToolCatalog>;

export function usePresetToolCatalog(base: string | null) {
  const api = useApi();
  const displayNames = useToolDisplayNames();

  // The base-schema read waits for a pick; the tool / preset / tag / overlay
  // reads run on the empty form so the base picker is grouped, labelled and filtered
  // before the first pick.
  const hasBase = base !== null && base !== '';

  const toolsQuery = useQuery({ queryKey: presetToolsKey, queryFn: () => api.listTools() });
  const presetsQuery = useQuery({ queryKey: presetsListKey, queryFn: () => api.listPresets() });
  const tagsQuery = useQuery({ queryKey: presetToolTagsKey, queryFn: () => api.listToolTags() });
  const toolMetaQuery = useQuery({
    queryKey: toolMetaKey,
    queryFn: () => api.listToolMeta(),
  });
  const schemaQuery = useQuery({
    queryKey: presetSchemaKey(base ?? ''),
    queryFn: () => api.getToolSchema(base ?? ''),
    enabled: hasBase,
  });

  // Tools whose EFFECTIVE visibility is hidden (`overlay.hidden ?? plugin declaration`)
  // are excluded from the picker exactly as they are from the tools screen.
  const hiddenNames = useMemo(
    () => hiddenToolNames(tagsQuery.data ?? [], toolMetaQuery.data?.meta ?? []),
    [tagsQuery.data, toolMetaQuery.data],
  );

  // A preset cannot be another preset's base: exclude every NON-conflicted preset name
  // (a conflicted row is never among the base options anyway). Effective-hidden tools
  // are excluded alongside them.
  const excludeNames = useMemo(
    () => [
      ...(presetsQuery.data ?? []).filter((row) => !row.conflicted).map((row) => row.name),
      ...hiddenNames,
    ],
    [presetsQuery.data, hiddenNames],
  );

  // The grouping map the picker reads: each tool's NATIVE tags unioned with its overlay
  // tags, de-duplicated so a tag in both sets is not shown twice.
  const tagsByTool = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const entry of tagsQuery.data ?? []) map[entry.name] = [...entry.tags];
    for (const entry of toolMetaQuery.data?.meta ?? []) {
      const merged = new Set([...(map[entry.tool_name] ?? []), ...entry.tags]);
      map[entry.tool_name] = [...merged];
    }
    return map;
  }, [tagsQuery.data, toolMetaQuery.data]);

  // The declared badges shown beneath the SELECTED base — native ∪ overlay. A failed
  // tags/meta read leaves the map empty (no chips shown).
  const badgesByTool = useMemo(
    () => toolBadgesByName(tagsQuery.data ?? [], toolMetaQuery.data?.meta ?? []),
    [tagsQuery.data, toolMetaQuery.data],
  );

  // Each tool's declared description, drawn under its option and searched with its
  // label. A failed tags read leaves the map empty (the search matches labels only).
  const toolDescriptions = useMemo(
    () => toolDescriptionsByName(tagsQuery.data ?? []),
    [tagsQuery.data],
  );

  const enrichmentFailed =
    tagsQuery.isLoadingError || toolMetaQuery.isLoadingError || schemaQuery.isLoadingError;
  const retryEnrichment = (): void => {
    if (tagsQuery.isLoadingError) void tagsQuery.refetch();
    if (toolMetaQuery.isLoadingError) void toolMetaQuery.refetch();
    if (schemaQuery.isLoadingError) void schemaQuery.refetch();
  };

  return {
    /** The enrichment reads, for the hosting dialog's line of a failed re-read; the picker
     *  says its own tools read. */
    reads: [presetsQuery, tagsQuery, toolMetaQuery, schemaQuery],
    toolsQuery,
    presetsQuery,
    tagsQuery,
    toolMetaQuery,
    schemaQuery,
    displayNames,
    excludeNames,
    tagsByTool,
    badgesByTool,
    toolDescriptions,
    enrichmentFailed,
    retryEnrichment,
    hints: inputFieldNames(schemaQuery.data?.input),
  };
}
