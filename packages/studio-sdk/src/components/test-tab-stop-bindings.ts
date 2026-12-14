/**
 * The names a source binds and WHERE each is visible, and the resolver that
 * follows a referenced name to the binding in scope at the reference.
 *
 * A name resolves lexically: the innermost function enclosing the reference
 * that binds it wins, then the module, then the module a relative import names.
 * A parameter binds its name with no definition, so it shadows an outer binding
 * and expands to nothing; a `const` inside one function is invisible to another.
 *
 * STATED LIMIT: a function's region is the unit of scope, so a `const` in a
 * nested block is visible to the whole function holding it; class methods are
 * not scopes.
 */
import { balancedFrom, readAssignmentValue } from './test-tab-stop-parse';

/** Source text and where it starts in its file. */
export interface SourceSpan {
  readonly text: string;
  readonly offset: number;
}

/** One bound name and the region of its file it is visible in. */
export interface Binding {
  readonly name: string;
  readonly scopeStart: number;
  readonly scopeEnd: number;
  /** What the name is defined as; `undefined` for a parameter or a destructured name. */
  readonly definition: SourceSpan | undefined;
}

/** A function's region: its parameter list through the end of its body. */
interface FunctionScope {
  readonly start: number;
  readonly end: number;
  readonly parameters: readonly string[];
}

/** A `function`'s region, and its keyword's position and block body. */
interface FunctionKeywordScope extends FunctionScope {
  readonly keyword: number;
  readonly body: SourceSpan;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*/;

/** `text` split at each top-level `separator`, brackets and quotes respected. */
function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | undefined;
  let from = 0;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] ?? '';
    if (quote !== undefined) {
      if (character === '\\') index += 1;
      else if (character === quote) quote = undefined;
      continue;
    }
    if ('"\'`'.includes(character)) quote = character;
    else if ('({[<'.includes(character)) depth += 1;
    else if (')}]'.includes(character) || (character === '>' && text[index - 1] !== '=')) {
      depth -= 1;
    } else if (character === separator && depth === 0) {
      parts.push(text.slice(from, index));
      from = index + 1;
    }
  }
  parts.push(text.slice(from));
  return parts.map((part) => part.trim()).filter((part) => part !== '');
}

/** The names a binding target binds: an identifier, or an object or array pattern. */
function boundNames(target: string): string[] {
  const trimmed = target.trim();
  if (trimmed.startsWith('...')) return boundNames(trimmed.slice(3));
  if (trimmed.startsWith('{')) {
    return splitTopLevel(balancedFrom(trimmed, 0, '{', '}').slice(1, -1), ',').flatMap(
      (property) => {
        if (property.startsWith('...')) return boundNames(property);
        const renamed = splitTopLevel(property, ':');
        return boundNames(renamed.length > 1 ? (renamed[1] ?? '') : (renamed[0] ?? ''));
      },
    );
  }
  if (trimmed.startsWith('[')) {
    return splitTopLevel(balancedFrom(trimmed, 0, '[', ']').slice(1, -1), ',').flatMap(boundNames);
  }
  const name = IDENTIFIER.exec(trimmed)?.[0];
  return name === undefined ? [] : [name];
}

/** The index of the `(` matching the `)` at `close`, walking backwards. */
function openingParenthesisBefore(source: string, close: number): number {
  let depth = 0;
  for (let index = close; index >= 0; index -= 1) {
    if (source[index] === ')') depth += 1;
    else if (source[index] === '(') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/** The end of an arrow's expression body: its top-level `,`/`;` or unmatched closer. */
function expressionEnd(source: string, start: number): number {
  let depth = 0;
  let quote: string | undefined;
  let index = start;
  for (; index < source.length; index += 1) {
    const character = source[index] ?? '';
    if (quote !== undefined) {
      if (character === '\\') index += 1;
      else if (character === quote) quote = undefined;
      continue;
    }
    if ('"\'`'.includes(character)) quote = character;
    else if ('({['.includes(character)) depth += 1;
    else if (')}]'.includes(character)) {
      if (depth === 0) break;
      depth -= 1;
    } else if ((character === ',' || character === ';') && depth === 0) break;
  }
  return index;
}

/** The block body opening at the first `{` at or after `from`. */
function blockFrom(source: string, from: number): SourceSpan {
  const brace = source.indexOf('{', from);
  if (brace === -1) return { text: '', offset: source.length };
  return { text: balancedFrom(source, brace, '{', '}'), offset: brace };
}

/** Every `function` (declaration or expression) and its region. */
function functionKeywordScopes(source: string): FunctionKeywordScope[] {
  const scopes: FunctionKeywordScope[] = [];
  for (const match of source.matchAll(/\bfunction\b\s*\*?\s*(?:[A-Za-z_$][\w$]*)?\s*/g)) {
    let open = match.index + match[0].length;
    if (source[open] === '<') open += balancedFrom(source, open, '<', '>').length;
    while (/\s/.test(source[open] ?? '')) open += 1;
    if (source[open] !== '(') continue;
    const parameters = balancedFrom(source, open, '(', ')');
    const body = blockFrom(source, open + parameters.length);
    scopes.push({
      keyword: match.index,
      start: open,
      end: body.offset + body.text.length,
      parameters: splitTopLevel(parameters.slice(1, -1), ',').flatMap(boundNames),
      body,
    });
  }
  return scopes;
}

/** Every arrow function, its parameters parenthesized or a lone identifier. */
function arrowScopes(source: string): FunctionScope[] {
  const scopes: FunctionScope[] = [];
  for (const match of source.matchAll(/=>/g)) {
    let before = match.index - 1;
    while (/\s/.test(source[before] ?? '')) before -= 1;
    let start: number;
    let parameters: string[];
    if (source[before] === ')') {
      start = openingParenthesisBefore(source, before);
      if (start === -1) continue;
      parameters = splitTopLevel(source.slice(start + 1, before), ',').flatMap(boundNames);
    } else {
      const lone = /[A-Za-z_$][\w$]*$/.exec(source.slice(0, before + 1));
      if (lone === null) continue;
      start = lone.index;
      parameters = [lone[0]];
    }
    let body = match.index + 2;
    while (/\s/.test(source[body] ?? '')) body += 1;
    const end =
      source[body] === '{'
        ? body + balancedFrom(source, body, '{', '}').length
        : expressionEnd(source, body);
    scopes.push({ start, end, parameters });
  }
  return scopes;
}

/** The innermost function region holding `position`, or the module's. */
function regionAt(
  scopes: readonly FunctionScope[],
  position: number,
  length: number,
): { start: number; end: number } {
  let region = { start: 0, end: length };
  for (const scope of scopes) {
    if (scope.start <= position && position < scope.end && scope.start >= region.start) {
      region = scope;
    }
  }
  return region;
}

/** Every binding `source` declares: parameters, `const`/`let`, and function declarations. */
export function bindingsIn(source: string): Binding[] {
  const functions = functionKeywordScopes(source);
  const scopes: FunctionScope[] = [...functions, ...arrowScopes(source)];
  const found: Binding[] = scopes.flatMap((scope) =>
    scope.parameters.map((name) => ({
      name,
      scopeStart: scope.start,
      scopeEnd: scope.end,
      definition: undefined,
    })),
  );
  const bind = (name: string, position: number, definition: SourceSpan | undefined): void => {
    const region = regionAt(scopes, position, source.length);
    found.push({ name, scopeStart: region.start, scopeEnd: region.end, definition });
  };
  for (const match of source.matchAll(
    /(?:^|\n)\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+(\w+)\s*[<(]/g,
  )) {
    const keyword = match.index + match[0].lastIndexOf('function');
    const declared = functions.find((candidate) => candidate.keyword === keyword);
    if (declared !== undefined) bind(match[1] ?? '', keyword, declared.body);
  }
  for (const match of source.matchAll(
    /(?:^|\n)\s*(?:export\s+)?(?:const|let)\s+(\w+)\s*(?::[^=\n]+)?=\s*/g,
  )) {
    const offset = match.index + match[0].length;
    bind(match[1] ?? '', offset, { text: readAssignmentValue(source, offset), offset });
  }
  for (const match of source.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:const|let)\s+([{[])/g)) {
    const open = match.index + match[0].length - 1;
    for (const name of boundNames(source.slice(open))) bind(name, open, undefined);
  }
  return found;
}

/** A name resolved to the file binding it and what it is defined as there. */
export interface ResolvedBinding {
  readonly home: string;
  readonly definition: SourceSpan;
}

/** Resolves a name referenced at a position in a file to the binding in scope there. */
export interface TabStopResolver {
  resolve(file: string, name: string, position: number): ResolvedBinding | undefined;
  /**
   * `span` with the definition of every name it references appended, to `depth`
   * hops — a class reaches its element through as many as three (the tag names a
   * helper, the helper names a table, the table holds the literal).
   */
  expand(span: SourceSpan, file: string, depth: number, seen: Set<string>): string;
}

/** A resolver over pre-scanned per-file bindings and import maps. */
export function createTabStopResolver(
  bindings: ReadonlyMap<string, readonly Binding[]>,
  imports: ReadonlyMap<string, Map<string, string>>,
): TabStopResolver {
  function inScope(file: string, name: string, position: number): Binding | undefined {
    let innermost: Binding | undefined;
    for (const binding of bindings.get(file) ?? []) {
      if (binding.name !== name) continue;
      if (position < binding.scopeStart || position >= binding.scopeEnd) continue;
      if (innermost === undefined || binding.scopeStart > innermost.scopeStart) innermost = binding;
    }
    return innermost;
  }

  function resolve(file: string, name: string, position: number): ResolvedBinding | undefined {
    const local = inScope(file, name, position);
    if (local !== undefined) {
      return local.definition === undefined
        ? undefined
        : { home: file, definition: local.definition };
    }
    const home = imports.get(file)?.get(name);
    if (home === undefined) return undefined;
    const exported = inScope(home, name, 0);
    return exported?.definition === undefined
      ? undefined
      : { home, definition: exported.definition };
  }

  function expand(span: SourceSpan, file: string, depth: number, seen: Set<string>): string {
    if (depth === 0) return span.text;
    let out = span.text;
    for (const match of span.text.matchAll(/(?<![\w.$])([A-Za-z_$][\w$]*)/g)) {
      const resolved = resolve(file, match[1] ?? '', span.offset + match.index);
      if (resolved === undefined) continue;
      const key = `${resolved.home}#${String(resolved.definition.offset)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out += `\n${expand(resolved.definition, resolved.home, depth - 1, seen)}`;
    }
    return out;
  }

  return { resolve, expand };
}
