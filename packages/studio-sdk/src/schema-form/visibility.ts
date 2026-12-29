/**
 * The single evaluator of a group's `visibleWhen` predicates — a static, declarative
 * field-visibility rule: a field is hidden when its own predicate fails, or when the
 * field its predicate names is hidden. The renderer (`ObjectFields`) and the
 * validator both call it so a field shown by the form is exactly the field validated at
 * submit, and a hidden field is neither rendered nor required. It reads only sibling
 * values already in the object; it never calls a consumer handler.
 *
 * A malformed predicate degrades to VISIBLE: the send-time server validation rejects a
 * malformed predicate loudly, so one never reaches a well-formed render, and showing a
 * field is the safe non-hiding default (a hidden-by-accident required field would dead-
 * end a form).
 */
import { isRecord, ownValue } from '../guards';
import { jsonEqual } from '../json-equal';
import type { JsonSchema } from './types';

const OPERATORS = ['equals', 'in', 'notEmpty'] as const;

/** What a `notEmpty` test counts as empty. A blank text is filled in. */
const EMPTY_VALUES: readonly unknown[] = [null, '', [], {}];

function isEmptyValue(value: unknown): boolean {
  return EMPTY_VALUES.some((empty) => jsonEqual(value, empty));
}

/** A property's own `visibleWhen`, judged: the field it reads, and whether it holds. */
interface Condition {
  readonly controller: string;
  readonly holds: boolean;
}

/** `undefined` for a property with no `visibleWhen`, or a malformed one. */
function conditionOf(
  schema: JsonSchema | undefined,
  values: Record<string, unknown>,
): Condition | undefined {
  const predicate: unknown = schema?.visibleWhen;
  if (!isRecord(predicate) || typeof predicate.field !== 'string') return undefined;
  const controller = predicate.field;
  // An unanswered field reads as null.
  const current = ownValue(values, controller) ?? null;

  if (OPERATORS.filter((operator) => operator in predicate).length !== 1) return undefined;
  if ('equals' in predicate) return { controller, holds: jsonEqual(current, predicate.equals) };
  if ('notEmpty' in predicate) return { controller, holds: !isEmptyValue(current) };
  if (!Array.isArray(predicate.in)) return undefined;
  return { controller, holds: predicate.in.some((one) => jsonEqual(current, one)) };
}

/**
 * Whether the field `name` of a group is visible against the group's current `values`: its
 * own condition holds, and so does that of every field above it, each condition naming the
 * next one up. `properties` is the whole group; a name it does not declare is visible.
 */
export function isFieldVisible(
  name: string,
  properties: Readonly<Record<string, JsonSchema>>,
  values: Record<string, unknown>,
): boolean {
  const judged = new Set<string>();
  let field = name;
  while (!judged.has(field)) {
    judged.add(field);
    const condition = conditionOf(ownValue(properties, field), values);
    if (condition === undefined) return true;
    if (!condition.holds) return false;
    field = condition.controller;
  }
  return true;
}
