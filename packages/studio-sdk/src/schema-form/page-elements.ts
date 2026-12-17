/**
 * A form page as one ordered list of elements: a field element names one of the
 * schema's top-level properties, and every other element is passed through as it is,
 * whatever its kind. An element's place in the list is its place on the page.
 *
 * {@link elementDrawingOrder} is the one drawing order, with {@link fieldDrawingOrder}
 * as its entry point for a plain list of property names, so every surface that orders
 * a page or a form draws it the same way.
 */
import type { JsonSchema } from './types';

/** A page element that draws the top-level property `name`. */
export interface FieldElement {
  readonly kind: 'field';
  readonly name: string;
}

/** Any page element; a `kind` of `'field'` marks a {@link FieldElement}. */
export interface PageElement {
  readonly kind: string;
}

/**
 * One stretch of a drawn page: a maximal run of consecutive field elements, by name,
 * or one other element, passed through untouched.
 */
export type PageElementRun<E extends PageElement> =
  | { readonly kind: 'fields'; readonly names: string[] }
  | { readonly kind: 'element'; readonly element: Exclude<E, FieldElement> };

function isFieldElement(element: PageElement): element is FieldElement {
  return element.kind === 'field';
}

/**
 * The time field elements that move, keyed by the name of the date they move after,
 * in their declared order. A time moves only when its date is a field element of the
 * list and does not itself point at another listed field; any other time (its date not
 * listed, a chain of times, a cycle) is absent and keeps its place.
 */
function movingTimesByDate<E extends PageElement>(
  elements: readonly E[],
  properties: Readonly<Record<string, JsonSchema>>,
): Map<string, (E & FieldElement)[]> {
  const listed = new Set(fieldNamesOf(elements));
  const targetOf = new Map<string, string>();
  for (const name of listed) {
    const dateName = Object.hasOwn(properties, name) ? properties[name]?.timeOf : undefined;
    if (typeof dateName === 'string' && dateName !== name && listed.has(dateName)) {
      targetOf.set(name, dateName);
    }
  }
  const timesOf = new Map<string, (E & FieldElement)[]>();
  for (const element of elements) {
    if (!isFieldElement(element)) continue;
    const dateName = targetOf.get(element.name);
    if (dateName === undefined || targetOf.has(dateName)) continue;
    const times = timesOf.get(dateName);
    if (times === undefined) timesOf.set(dateName, [element]);
    else times.push(element);
  }
  return timesOf;
}

/**
 * `elements` in drawing order: each field element whose property is a `timeOf` time
 * moved to sit right after the field element of the date it names (under the
 * conditions of {@link movingTimesByDate}). Every other element, a non-field element
 * included, keeps its relative order, so an element declared between a date and its
 * time lands after the time. The element objects are returned as given. Pure and
 * idempotent.
 */
export function elementDrawingOrder<E extends PageElement>(
  elements: readonly E[],
  properties: Readonly<Record<string, JsonSchema>>,
): E[] {
  const timesOf = movingTimesByDate(elements, properties);
  const moved = new Set([...timesOf.values()].flat().map((element) => element.name));
  const ordered: E[] = [];
  for (const element of elements) {
    if (!isFieldElement(element)) {
      ordered.push(element);
      continue;
    }
    if (moved.has(element.name)) continue;
    ordered.push(element);
    ordered.push(...(timesOf.get(element.name) ?? []));
  }
  return ordered;
}

/**
 * `names` in the drawing order of {@link elementDrawingOrder}, for a list of property
 * names: one page's fields, or every property of a page-less form or a readback.
 */
export function fieldDrawingOrder(
  names: readonly string[],
  properties: Readonly<Record<string, JsonSchema>>,
): string[] {
  const elements = names.map((name): FieldElement => ({ kind: 'field', name }));
  return fieldNamesOf(elementDrawingOrder(elements, properties));
}

/**
 * `elements` in drawing order, grouped into runs: each maximal stretch of consecutive
 * field elements becomes one `fields` run of their names, and every other element its
 * own `element` run.
 */
export function pageElementRuns<E extends PageElement>(
  elements: readonly E[],
  properties: Readonly<Record<string, JsonSchema>>,
): PageElementRun<E>[] {
  const runs: PageElementRun<E>[] = [];
  let names: string[] | undefined;
  for (const element of elementDrawingOrder(elements, properties)) {
    if (isFieldElement(element)) {
      if (names === undefined) {
        names = [];
        runs.push({ kind: 'fields', names });
      }
      names.push(element.name);
    } else {
      names = undefined;
      runs.push({ kind: 'element', element: element as Exclude<E, FieldElement> });
    }
  }
  return runs;
}

/** The names of the field elements of `elements`, in their declared order. */
export function fieldNamesOf(elements: readonly PageElement[]): string[] {
  return elements.filter(isFieldElement).map((element) => element.name);
}

/** Every element of `elements` that is not a field element, in its declared order. */
export function displayBlocksOf<E extends PageElement>(
  elements: readonly E[],
): Exclude<E, FieldElement>[] {
  return elements.filter(
    (element): element is Exclude<E, FieldElement> => !isFieldElement(element),
  );
}
