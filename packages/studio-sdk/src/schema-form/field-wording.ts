/** A host's own words over the errors a validation found, by the root field each lies inside. */
import { ownValue } from '../guards';
import type { FieldWords } from './types';

/**
 * Replace each shape error inside a root property whose words carry an `invalid`
 * sentence with that sentence, and each missing required value inside a root property
 * whose words carry a `required` sentence with that one; every other error keeps its
 * own message.
 */
export function applyFieldWording(
  fieldWording: Readonly<Record<string, FieldWords>>,
  errors: Record<string, string>,
  shapeErrorFields: ReadonlyMap<string, string>,
  requiredFields: ReadonlyMap<string, string>,
): void {
  for (const [path, field] of shapeErrorFields) {
    const invalid = ownValue(fieldWording, field)?.invalid;
    if (invalid !== undefined) errors[path] = invalid;
  }
  for (const [path, field] of requiredFields) {
    const required = ownValue(fieldWording, field)?.required;
    if (required !== undefined) errors[path] = required;
  }
}
