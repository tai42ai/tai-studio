/**
 * TanStack Query key factory for the states surface. Centralising the keys keeps
 * the query definitions and the post-mutation invalidations referring to the exact
 * same tuples — no drift.
 *
 * The management list is keyed `['states', 'list']`; a single state's composite read
 * (declaration + attachments + regimes) `['states', 'detail', name]`, its stats
 * `['states', 'stats', name]`, its consumers `['states', 'consumers', name]`, and its
 * migrations `['states', 'migrations', name]`. A
 * per-subject record and its audit trail carry the subject's four-part identity in the
 * key so two subjects of the same state never share a cache slot. The template-document
 * catalog and the conversation-target list are SIBLINGS of the state list, so
 * invalidating one state never refetches them.
 */
import type { StateAttachBody } from '@tai42/api-client';
import { stateAttachmentsKey, statesListKey, stateTemplatesKey } from '@tai42/studio-sdk';

// The state list, the state-template catalog and a state's attachments are also read by
// every state-binding door screen (presets, routes, hooks, schedules), and a door's save
// refreshes a bound state's attachments and composite read; those screens cannot import this
// feature, so the four shared keys live in the SDK seam and are re-exported here for the
// states feature's own reads and invalidations. Their values stay under this file's root.
export {
  stateAttachmentsKey,
  stateDetailKey,
  statesListKey,
  stateTemplatesKey,
} from '@tai42/studio-sdk';

/** The root segment every states query key shares. */
export const STATES_KEY_ROOT = 'states';

/** The structural four-part subject identity both `StateSubject` and `StateSubjectRef` satisfy. */
interface SubjectLike {
  readonly target_kind: string;
  readonly target_name: string;
  readonly kind: string;
  readonly key: string;
}

/** Key for one state's record/subject stats, by name. */
export function stateStatsKey(name: string): readonly [typeof STATES_KEY_ROOT, 'stats', string] {
  return [STATES_KEY_ROOT, 'stats', name];
}

/** Key for one state's consumers (the union of registered listers), by name. */
export function stateConsumersKey(
  name: string,
): readonly [typeof STATES_KEY_ROOT, 'consumers', string] {
  return [STATES_KEY_ROOT, 'consumers', name];
}

/** The key prefixes of the per-state reads a list row counts, those of every state: records, templates, consumers. */
export const rowCountKeys: readonly (readonly string[])[] = [
  stateStatsKey,
  stateAttachmentsKey,
  stateConsumersKey,
].map((key) => key('').slice(0, 2));

/** Key for one state's migrations, by name. */
export function stateMigrationsKey(
  name: string,
): readonly [typeof STATES_KEY_ROOT, 'migrations', string] {
  return [STATES_KEY_ROOT, 'migrations', name];
}

/** Key for the platform's answer to one attach, by state, template and the attach's body. */
export function stateAttachCheckKey(
  name: string,
  template: string,
  body: StateAttachBody,
): readonly [typeof STATES_KEY_ROOT, 'attach-check', string, string, StateAttachBody] {
  return [STATES_KEY_ROOT, 'attach-check', name, template, body];
}

/** Key for one state-template document (`GET /api/state-templates/{name}`), by name. */
export function stateTemplateDetailKey(
  name: string,
): readonly [typeof STATES_KEY_ROOT, 'state-template', string] {
  return [STATES_KEY_ROOT, 'state-template', name];
}

/** Key for a keyset page of a state's subjects of one kind. */
export function stateSubjectsKey(
  name: string,
  kind: string,
): readonly [typeof STATES_KEY_ROOT, 'subjects', string, string] {
  return [STATES_KEY_ROOT, 'subjects', name, kind];
}

/** Key for a content search over a state's records. */
export function stateSearchKey(
  name: string,
  query: string,
): readonly [typeof STATES_KEY_ROOT, 'search', string, string] {
  return [STATES_KEY_ROOT, 'search', name, query];
}

/**
 * A stable, collision-free string identity for one subject — its four fields joined
 * so the query cache and the URL search agree on the same subject. Never split on it
 * to recover the parts (a key may itself contain the separators); it is an opaque tag.
 */
export function subjectIdentity(subject: SubjectLike): string {
  return JSON.stringify([subject.target_kind, subject.target_name, subject.kind, subject.key]);
}

/** Key for one subject's record document, by state name + subject identity. */
export function stateRecordKey(
  name: string,
  subject: SubjectLike,
): readonly [typeof STATES_KEY_ROOT, 'record', string, string] {
  return [STATES_KEY_ROOT, 'record', name, subjectIdentity(subject)];
}

/** Key for one subject's audit trail (the writes ledger), by state name + subject. */
export function stateWritesKey(
  name: string,
  subject: SubjectLike,
): readonly [typeof STATES_KEY_ROOT, 'writes', string, string] {
  return [STATES_KEY_ROOT, 'writes', name, subjectIdentity(subject)];
}

/**
 * The second segment of each per-state view a schema change reaches: the composite read and its
 * attachments, the migration history, and the record views, whose documents a migration rewrites.
 */
const SCHEMA_CHANGE_VIEWS = [
  'detail',
  'attachments',
  'migrations',
  'subjects',
  'search',
  'record',
  'writes',
] as const;

/**
 * The key prefixes a change of `state`'s effective schema reaches; with no `state`, those of
 * every state. The list and both template reads carry facts derived from all states.
 */
export function schemaChangeKeys(state?: string): readonly (readonly string[])[] {
  return [
    statesListKey,
    stateTemplatesKey,
    [STATES_KEY_ROOT, 'state-template'],
    ...SCHEMA_CHANGE_VIEWS.map((view) =>
      state === undefined ? [STATES_KEY_ROOT, view] : [STATES_KEY_ROOT, view, state],
    ),
  ];
}

/** Key for the conversation-target list feeding the record-lookup target picker. */
export const conversationTargetsKey = [STATES_KEY_ROOT, 'targets'] as const;

/** The status filters the pending-saves list door takes. */
export type PendingSavesFilter = 'failed' | 'awaiting_outcome' | 'parked' | 'outstanding';

/** Key for one page-set of pending saves, by the card's status filter. */
export function statePendingSavesKey(
  status: PendingSavesFilter,
): readonly [typeof STATES_KEY_ROOT, 'pending-saves', string] {
  return [STATES_KEY_ROOT, 'pending-saves', status];
}
