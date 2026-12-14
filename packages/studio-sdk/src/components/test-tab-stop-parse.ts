/**
 * The low-level parsing behind `tabStopsIn`: balanced-bracket and value scanning,
 * a tag's attribute value, and the two per-tag predicates — `tagDeclaresTab` (is
 * this a tab stop?) and `taiClassesOf` (which `tai-*` classes does it wear?).
 */
import type { SourceSpan, TabStopResolver } from './test-tab-stop-bindings';

/**
 * The text from `start` to the character closing the bracket it opens, quotes
 * respected so a brace inside a string neither opens nor closes anything.
 */
export function balancedFrom(source: string, start: number, open: string, close: string): string {
  let depth = 0;
  let quote: string | undefined;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (quote !== undefined) {
      if (character === '\\') {
        index += 1;
        continue;
      }
      if (character === quote) quote = undefined;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }
    if (character === open) depth += 1;
    else if (character === close) {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  return source.slice(start);
}

/**
 * The RHS of a `const`/`let` assignment beginning at `start`: text up to the
 * top-level `;`, with brackets and quotes tracked so a `;` inside either does not
 * end it.
 */
const QUOTE_CHARS = '"\'`';
const OPEN_BRACKETS = '{([';
const CLOSE_BRACKETS = '})]';

export function readAssignmentValue(source: string, start: number): string {
  let end = start;
  let depth = 0;
  let quote: string | undefined;
  for (; end < source.length; end += 1) {
    const character = source[end] ?? '';
    if (quote !== undefined) {
      if (character === '\\') end += 1;
      else if (character === quote) quote = undefined;
      continue;
    }
    if (QUOTE_CHARS.includes(character)) quote = character;
    else if (OPEN_BRACKETS.includes(character)) depth += 1;
    else if (CLOSE_BRACKETS.includes(character)) depth -= 1;
    else if (character === ';' && depth === 0) break;
  }
  return source.slice(start, end);
}

/**
 * The index of the `>` closing an opening tag whose attribute run starts at
 * `from`, quotes and brace depth tracked so a `>` inside a `className` expression
 * (`{x > 0 ? a : b}`) is not mistaken for it.
 */
export function scanToTagClose(source: string, from: number): number {
  let end = from;
  let depth = 0;
  let quote: string | undefined;
  for (; end < source.length; end += 1) {
    const character = source[end];
    if (quote !== undefined) {
      if (character === '\\') end += 1;
      else if (character === quote) quote = undefined;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') quote = character;
    else if (character === '{') depth += 1;
    else if (character === '}') depth -= 1;
    else if (character === '>' && depth === 0) break;
  }
  return end;
}

/** One opening JSX tag: its element name and everything between that and the `>`. */
export interface OpeningTag {
  readonly name: string;
  readonly attributes: SourceSpan;
}

/**
 * The value written for `attribute`, unquoted or unbraced, and where it starts in
 * the file; `undefined` when the tag does not write it at all, which is the
 * difference between "no `tabIndex`" and "`tabIndex={-1}`".
 */
export function attributeValue(attributes: SourceSpan, attribute: string): SourceSpan | undefined {
  const text = attributes.text;
  const written = new RegExp(String.raw`(?<![\w-])${attribute}\s*=`).exec(text);
  if (written === null) return undefined;
  let index = written.index + written[0].length;
  while (/\s/.test(text[index] ?? '')) index += 1;
  const opener = text[index];
  const offset = attributes.offset + index + 1;
  if (opener === '"' || opener === "'") {
    const close = text.indexOf(opener, index + 1);
    return { text: text.slice(index + 1, close === -1 ? text.length : close), offset };
  }
  if (opener === '{') return { text: balancedFrom(text, index, '{', '}').slice(1, -1), offset };
  return { text: '', offset };
}

/** The elements that are in the tab order with no `tabIndex` of their own. */
const NATIVELY_FOCUSABLE = new Set(['button', 'a', 'input', 'textarea', 'select', 'summary']);

/** A `tabIndex` that takes the element OUT of the tab order. */
const NEGATIVE_TAB_INDEX = /^\s*-/;

/** A props object that puts its target in the tab order. */
const SPREADS_TAB_INDEX = /tabIndex\s*:\s*(?!\s*-)/;

/** Whether a spread props object on the tag declares a non-negative `tabIndex`. */
function spreadDeclaresTab(tag: OpeningTag, file: string, resolver: TabStopResolver): boolean {
  for (const spread of tag.attributes.text.matchAll(/\{\s*\.\.\.\s*([A-Za-z_$][\w$]*)/g)) {
    const position = tag.attributes.offset + spread.index + spread[0].length - 1;
    const resolved = resolver.resolve(file, spread[1] ?? '', position);
    if (
      resolved !== undefined &&
      SPREADS_TAB_INDEX.test(resolver.expand(resolved.definition, resolved.home, 2, new Set()))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Whether the tag is a keyboard tab stop: a natively focusable element, an element
 * with a non-negative `tabIndex`, or one spreading a props object that declares one.
 */
export function tagDeclaresTab(tag: OpeningTag, file: string, resolver: TabStopResolver): boolean {
  const native =
    NATIVELY_FOCUSABLE.has(tag.name) &&
    (tag.name !== 'a' || /(?<![\w-])href\s*=/.test(tag.attributes.text));
  if (native) return true;
  const written = attributeValue(tag.attributes, 'tabIndex');
  if (written !== undefined && !NEGATIVE_TAB_INDEX.test(written.text)) return true;
  return spreadDeclaresTab(tag, file, resolver);
}

/** The `tai-*` classes the tag wears, expanded through its bindings to `depth` 3. */
export function taiClassesOf(tag: OpeningTag, file: string, resolver: TabStopResolver): string[] {
  const className = attributeValue(tag.attributes, 'className');
  if (className === undefined) return [];
  return [
    ...new Set(
      [
        ...resolver
          .expand(className, file, 3, new Set())
          .matchAll(/(?<![\w-])(tai-[a-z][\w-]*)(?![\w])/g),
      ]
        .map((match) => `.${match[1] ?? ''}`)
        .filter((name) => !name.endsWith('-')),
    ),
  ];
}
