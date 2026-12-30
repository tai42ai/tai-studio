/**
 * The schema a form of settings is drawn from, out of what the server answers where a thing
 * declares which settings it takes.
 */
import { isRecord } from '../guards';
import type { JsonSchema } from './types';

/** The `served` settings schema, or `null` where it is none or declares no setting. */
export function settingsSchemaOf(served: unknown): JsonSchema | null {
  if (!isRecord(served) || !isRecord(served.properties)) return null;
  return Object.keys(served.properties).length === 0 ? null : served;
}
