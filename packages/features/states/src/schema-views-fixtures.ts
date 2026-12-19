/** Seeds the cached views a state's schema change reaches, to check that a door refreshes them. */
import type { QueryClient, QueryKey } from '@tanstack/react-query';

import {
  stateAttachmentsKey,
  stateDetailKey,
  stateMigrationsKey,
  stateRecordKey,
  stateSearchKey,
  statesListKey,
  stateSubjectsKey,
  stateTemplateDetailKey,
  stateTemplatesKey,
  stateWritesKey,
} from './keys';

const SUBJECT = { target_kind: 'agent', target_name: 'assistant', kind: 'person', key: 'p-1' };

/** Every cached view a schema change of `state`, through the template `notes`, reaches. */
function schemaViews(state: string): readonly QueryKey[] {
  return [
    statesListKey,
    stateTemplatesKey,
    stateTemplateDetailKey('notes'),
    stateDetailKey(state),
    stateAttachmentsKey(state),
    stateMigrationsKey(state),
    [...stateSubjectsKey(state, 'person'), 'first'],
    stateSearchKey(state, '{}'),
    stateRecordKey(state, SUBJECT),
    stateWritesKey(state, SUBJECT),
  ];
}

/**
 * Fills each of `state`'s views the screen under test does not read itself, and returns a
 * reader of the ones still holding what was seeded.
 */
export function seedSchemaViews(queryClient: QueryClient, state: string): () => QueryKey[] {
  const seeded = schemaViews(state).filter((key) => queryClient.getQueryState(key) === undefined);
  for (const key of seeded) queryClient.setQueryData(key, 'seeded');
  return () => seeded.filter((key) => queryClient.getQueryState(key)?.isInvalidated !== true);
}
