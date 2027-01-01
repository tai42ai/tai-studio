/** Preset CRUD, versioning and validation sub-client. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import type {
  ConversionLine,
  PresetExtensionElement,
  PresetHolderAction,
  StateBinding,
  TemplatedText,
} from '../schemas';
import * as s from '../schemas';
import { sharedRecord, type ShareRequest } from '../schemas/sharing';
import type { Transport } from './transport';

/**
 * Body for creating a preset (POST `/api/presets`). `description` is the bound
 * tool's LLM-facing docstring — REQUIRED non-empty on every create path (the door
 * rejects an empty one with a 422); it is never the tool_meta `display_name`.
 * `extensions` is the combos list, none when omitted or empty. `output_schema` is the
 * optional author-set output JSON Schema; `input_schema` is the optional author-set
 * input JSON Schema, read by the router as a top-level version field. `input_map` is
 * the optional jq program that turns the caller's input into the base tool's
 * arguments (it needs an `input_schema`); `output_map` is the optional jq program that
 * reshapes the base tool's result before the output schema is checked. Each map is
 * inline `content` or a stored template `id` (a plain string is inline jq).
 * `conversions` are the lines that say which files a run converts, none when omitted. Each combo
 * element is a bare extension name or a `{ name, config }` mapping. Categorization
 * tags live in the tool_meta overlay, written after a successful create — never in
 * this body.
 */
export interface CreatePresetBody {
  readonly name: string;
  readonly base_tool: string;
  readonly description: string;
  readonly fixed_kwargs?: Record<string, unknown>;
  readonly extensions?: readonly PresetExtensionElement[][];
  readonly output_schema?: Record<string, unknown> | null;
  readonly input_schema?: Record<string, unknown> | null;
  readonly input_map?: TemplatedText | string | null;
  readonly output_map?: TemplatedText | string | null;
  // The optional door-layer state binding applied around every run of this preset.
  readonly state_binding?: StateBinding | null;
  readonly conversions?: readonly ConversionLine[];
}

/**
 * Body for saving a new preset version (POST `/api/presets/{name}/versions`). At
 * least one field must be provided (an empty body is a loud 400). Each field's
 * sentinel is uniform: omitted carries the active version's value forward; an
 * explicit `[]` clears `extensions`, and an explicit `null` clears `output_schema`
 * or `input_schema`. `input_schema` is the optional author-set input JSON Schema and
 * follows the same carry-forward sentinel as `output_schema`. `state_binding` is the
 * optional door-layer binding and follows the same sentinel: omitted carries the active
 * one forward, an explicit `null` clears it. `input_map` and `output_map` follow the same
 * sentinel: omitted carries the active map forward, an explicit `null` clears it.
 * `description` carries forward when omitted;
 * an explicit non-empty string sets it (the API rejects an explicit empty one).
 * Categorization tags are not a version field — they live in the tool_meta overlay.
 */
// jscpd:ignore-start — the release check reads a published interface's members where it is declared, an inherited one as removed
export interface SavePresetVersionBody {
  readonly fixed_kwargs?: Record<string, unknown>;
  readonly description?: string;
  readonly extensions?: readonly PresetExtensionElement[][];
  readonly output_schema?: Record<string, unknown> | null;
  readonly input_schema?: Record<string, unknown> | null;
  readonly input_map?: TemplatedText | string | null;
  readonly output_map?: TemplatedText | string | null;
  readonly state_binding?: StateBinding | null;
}
// jscpd:ignore-end

export function presetsClient(t: Transport) {
  const { req } = t;
  return {
    // Every preset is store-backed and versioned; the list is the single
    // management population (the presets plus the conflicted quarantined rows).
    listPresets: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_presets.path, s.presetList, { signal }),
    createPreset: (body: CreatePresetBody) =>
      req(apiRoutes.post_api_presets.path, s.presetRecord, { method: 'POST', body }),
    getPreset: (name: string, signal?: AbortSignal) =>
      req(buildPath(apiRoutes.get_api_presets_name.path, { name }), s.presetDetail, { signal }),
    listPresetVersions: (name: string, signal?: AbortSignal) =>
      req(buildPath(apiRoutes.get_api_presets_name_versions.path, { name }), s.presetVersionList, {
        signal,
      }),
    getPresetVersion: (name: string, version: number, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_presets_name_versions_version.path, {
          name,
          version: String(version),
        }),
        s.presetVersion,
        { signal },
      ),
    savePresetVersion: (name: string, body: SavePresetVersionBody) =>
      req(
        buildPath(apiRoutes.post_api_presets_name_versions.path, { name }),
        s.presetVersionSaved,
        {
          method: 'POST',
          body,
        },
      ),
    rollbackPreset: (name: string, version: number) =>
      req(buildPath(apiRoutes.post_api_presets_name_rollback.path, { name }), s.presetRollback, {
        method: 'POST',
        body: { version },
      }),
    deletePreset: (name: string) =>
      req(buildPath(apiRoutes.delete_api_presets_name.path, { name }), s.presetDeleted, {
        method: 'DELETE',
      }),
    renamePreset: (name: string, newName: string) =>
      req(buildPath(apiRoutes.post_api_presets_name_rename.path, { name }), s.presetRenamed, {
        method: 'POST',
        body: { new_name: newName },
      }),
    // Every holder that would refuse this preset's rename or delete. A dialog
    // preflights it to list the holders before the server's 409 backstop.
    getPresetReferees: (name: string, action: PresetHolderAction, signal?: AbortSignal) =>
      req(buildPath(apiRoutes.get_api_presets_name_referees.path, { name }), s.holdersPreview, {
        query: { action },
        signal,
      }),
    // The dry-run verdict of a create: `valid` plus the server's verbatim `error` message.
    // Both verdicts are HTTP 200.
    validatePreset: (body: CreatePresetBody) =>
      req(apiRoutes.post_api_presets_validate.path, s.presetValidation, { method: 'POST', body }),
    // The dry-run verdict of a new version of `name`, a body naming no field included.
    validatePresetVersion: (name: string, body: SavePresetVersionBody) =>
      req(
        buildPath(apiRoutes.post_api_presets_name_versions_validate.path, { name }),
        s.presetValidation,
        { method: 'POST', body },
      ),
    // Replace one version's `tags` annotation — labels on an immutable body, so no
    // rebind. Returns the re-annotated identity + new tag list.
    setPresetVersionTags: (name: string, version: number, tags: readonly string[]) =>
      req(
        buildPath(apiRoutes.put_api_presets_name_versions_version_tags.path, {
          name,
          version: String(version),
        }),
        s.presetVersionTags,
        { method: 'PUT', body: { tags } },
      ),
    sharePreset: (name: string, body: ShareRequest) =>
      req(buildPath(apiRoutes.post_api_presets_name_share.path, { name }), sharedRecord, {
        method: 'POST',
        body,
      }),
    unsharePreset: (name: string) =>
      req(buildPath(apiRoutes.post_api_presets_name_unshare.path, { name }), sharedRecord, {
        method: 'POST',
      }),
  };
}
