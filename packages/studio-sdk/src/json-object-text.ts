import { errorMessage } from './errors';
import { isRecord } from './guards';

/**
 * The JSON object typed as `text`, `undefined` for a blank one. Text that is no JSON, or is JSON
 * of another type, throws an `Invalid JSON: …` error; `label` names the field in the latter's.
 */
export function parseJsonObjectText(
  text: string,
  label: string,
): Record<string, unknown> | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch (error) {
    throw new Error(`Invalid JSON: ${errorMessage(error)}`, { cause: error });
  }
  if (!isRecord(value)) throw new Error(`Invalid JSON: ${label} must be a JSON object.`);
  return value;
}
