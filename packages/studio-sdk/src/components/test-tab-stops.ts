/**
 * The KEYBOARD TAB STOPS this repository renders, and the design-system classes
 * each one wears, read out of the JSX.
 *
 * The visible-focus contract needs a set of ring bearers that is DERIVED. A hand
 * list of class names enforced in one direction goes stale the day someone adds
 * a focusable element: a scrolling pane given `tabIndex={0}` and a class of its
 * own is a real tab stop with no ring, and no assertion built from the sheet
 * alone can know it exists — `cursor: pointer` is a control's affordance, and a
 * scrollable pane declares none. The evidence for "this is keyboard-reachable"
 * is in the TSX, so that is where it is read from.
 *
 * A tab stop is an opening tag that is one of:
 *   - a natively focusable element (`<button>`, `<a href>`, `<input>`,
 *     `<textarea>`, `<select>`, `<summary>`);
 *   - an element carrying a NON-NEGATIVE `tabIndex`. `tabIndex={-1}` is left out:
 *     it takes the element OUT of the tab order and leaves it a programmatic
 *     focus target, which is the heading a route change moves focus to, not a
 *     surface a keyboard walks onto;
 *   - an element spreading a props object whose binding declares such a
 *     `tabIndex` — the shape a hook returns (`{...region}`), which is how the
 *     scrolling regions in this package become tab stops at all.
 *
 * The classes are read from `className`'s string and template text, and from the
 * declarations its names resolve to — through the TypeScript checker, so a name
 * means the binding in scope at the tag, across relative imports — because a
 * control names its class through a constant far more often than inline: `controlClassName(
 * TEXTAREA_CLASS, className)` puts `.tai-textarea` on a `<textarea>` with the
 * string nowhere near the tag. A parameter or a destructured name holds no value
 * of its own, so it contributes nothing.
 *
 * STATED LIMIT, because a blind spot that is named is bounded: focusability is
 * read off the tag in the file that writes it. A class handed to a COMPONENT
 * that renders the focusable element (`<AppLink className="tai-nav-link">`, a
 * Radix `Content` that stamps its own `tabIndex`) is not attributed to the
 * element that component renders, so such a bearer is not derived here and its
 * caller must account for it.
 */
import { readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

import ts from 'typescript';

/** Directories that hold no rendered source: build output and dependencies. */
const SKIP_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'coverage',
  '.turbo',
  'build',
  '__snapshots__',
]);

/**
 * Product source below `directory`: the files that can put a class on an
 * element. Tests, harnesses and the SDK's own `testing` entry are OUT — an
 * element that only a test renders is not a surface any user tabs onto.
 */
export function productSourcesWithin(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory)) {
    if (SKIP_DIRECTORIES.has(entry)) continue;
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      found.push(...productSourcesWithin(path));
      continue;
    }
    if (!/\.tsx?$/.test(entry)) continue;
    if (/\.(?:test|spec)\.tsx?$/.test(entry)) continue;
    if (entry.startsWith('test-')) continue;
    if (/test-utils|test-harness/.test(path)) continue;
    if (path.includes(join('src', 'testing'))) continue;
    found.push(path);
  }
  return found;
}

/** The elements that are in the tab order with no `tabIndex` of their own. */
const NATIVELY_FOCUSABLE = new Set(['button', 'a', 'input', 'textarea', 'select', 'summary']);

/**
 * How many declarations an attribute is followed through: a class reaches its
 * element through as many as three (the tag names a helper, the helper names a
 * table, the table holds the literal), and a spread its `tabIndex` through the
 * binding it names and two more.
 */
const DECLARATION_HOPS = 3;

/** A `tai-*` class name in a string or template text. */
const TAI_CLASS = /(?<![\w-])(tai-[a-z][\w-]*)(?![\w])/g;

/** The program over `files`: JSX kept, relative imports resolved among `files` alone. */
function programOver(files: readonly string[]): ts.Program {
  return ts.createProgram(files, {
    jsx: ts.JsxEmit.Preserve,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noResolve: true,
    noLib: true,
    types: [],
  });
}

/** The attribute `name` the tag writes, `undefined` when it does not write it. */
function attributeOf(tag: ts.JsxOpeningLikeElement, name: string): ts.JsxAttribute | undefined {
  return tag.attributes.properties.find(
    (attribute): attribute is ts.JsxAttribute =>
      ts.isJsxAttribute(attribute) &&
      ts.isIdentifier(attribute.name) &&
      attribute.name.text === name,
  );
}

/** Whether `value` takes its element OUT of the tab order: `-1`, `{-1}`, `"-1"`. */
function isNegativeTabIndex(value: ts.Node): boolean {
  if (ts.isStringLiteral(value)) return value.text.trim().startsWith('-');
  return ts.isPrefixUnaryExpression(value) && value.operator === ts.SyntaxKind.MinusToken;
}

/** What a name's declaration contributes: a `const`'s value or a function's body. */
function declaredValueOf(declaration: ts.Declaration): ts.Node | undefined {
  if (ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name)) {
    return declaration.initializer;
  }
  if (ts.isFunctionDeclaration(declaration)) return declaration.body;
  return undefined;
}

/** The symbol the identifier refers to, through an import to the declaration it names. */
function referencedSymbol(
  identifier: ts.Identifier,
  checker: ts.TypeChecker,
): ts.Symbol | undefined {
  const parent = identifier.parent;
  const symbol = ts.isShorthandPropertyAssignment(parent)
    ? checker.getShorthandAssignmentValueSymbol(parent)
    : checker.getSymbolAtLocation(identifier);
  if (symbol === undefined) return undefined;
  return symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

/**
 * Whether the identifier is a reference to follow: not a declaration's own name
 * and not a member after `.`, which its object's value already holds.
 */
function isFollowedReference(identifier: ts.Identifier): boolean {
  const parent = identifier.parent;
  if (ts.isShorthandPropertyAssignment(parent)) return true;
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === identifier;
  return !('name' in parent && parent.name === identifier);
}

/** Every identifier below `node` that is a reference to follow. */
function referencesWithin(node: ts.Node): ts.Identifier[] {
  const found: ts.Identifier[] = [];
  const visit = (child: ts.Node): void => {
    if (ts.isIdentifier(child) && isFollowedReference(child)) found.push(child);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

/** `node` and the declared values its references reach, to `DECLARATION_HOPS` hops. */
function valuesReachedFrom(node: ts.Node, checker: ts.TypeChecker): ts.Node[] {
  const reached = new Set<ts.Node>([node]);
  let frontier: ts.Node[] = [node];
  for (let hop = 0; hop < DECLARATION_HOPS; hop += 1) {
    const next: ts.Node[] = [];
    for (const identifier of frontier.flatMap(referencesWithin)) {
      for (const declaration of referencedSymbol(identifier, checker)?.declarations ?? []) {
        const value = declaredValueOf(declaration);
        if (value === undefined || reached.has(value)) continue;
        reached.add(value);
        next.push(value);
      }
    }
    frontier = next;
  }
  return [...reached];
}

/** Every node below each of `roots`, the roots included. */
function nodesWithin(roots: readonly ts.Node[]): ts.Node[] {
  const found: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    found.push(node);
    ts.forEachChild(node, visit);
  };
  for (const root of roots) visit(root);
  return found;
}

/** Whether a spread props object on the tag declares a non-negative `tabIndex`. */
function spreadDeclaresTab(tag: ts.JsxOpeningLikeElement, checker: ts.TypeChecker): boolean {
  return tag.attributes.properties.some(
    (attribute) =>
      ts.isJsxSpreadAttribute(attribute) &&
      nodesWithin(valuesReachedFrom(attribute.expression, checker)).some(
        (node) =>
          ts.isPropertyAssignment(node) &&
          ts.isIdentifier(node.name) &&
          node.name.text === 'tabIndex' &&
          !isNegativeTabIndex(node.initializer),
      ),
  );
}

/**
 * Whether the tag is a keyboard tab stop: a natively focusable element, an element
 * with a non-negative `tabIndex`, or one spreading a props object that declares one.
 */
function tagDeclaresTab(tag: ts.JsxOpeningLikeElement, checker: ts.TypeChecker): boolean {
  const name = tag.tagName.getText();
  if (NATIVELY_FOCUSABLE.has(name) && (name !== 'a' || attributeOf(tag, 'href') !== undefined)) {
    return true;
  }
  const tabIndex = attributeOf(tag, 'tabIndex')?.initializer;
  const written =
    tabIndex !== undefined && ts.isJsxExpression(tabIndex) ? tabIndex.expression : tabIndex;
  if (written !== undefined && !isNegativeTabIndex(written)) return true;
  return spreadDeclaresTab(tag, checker);
}

/** The `tai-*` classes the tag wears: `className`'s text and what its names reach. */
function taiClassesOf(tag: ts.JsxOpeningLikeElement, checker: ts.TypeChecker): string[] {
  const className = attributeOf(tag, 'className')?.initializer;
  if (className === undefined) return [];
  const text = nodesWithin(valuesReachedFrom(className, checker))
    .filter(
      (node): node is ts.StringLiteral | ts.TemplateLiteralToken =>
        ts.isStringLiteral(node) || ts.isTemplateLiteralToken(node),
    )
    .map((node) => node.text)
    .join('\n');
  return [
    ...new Set(
      [...text.matchAll(TAI_CLASS)]
        .map((match) => `.${match[1] ?? ''}`)
        .filter((name) => !name.endsWith('-')),
    ),
  ];
}

export interface TabStop {
  /** The file the tag is written in, for a legible failure. */
  readonly file: string;
  /** The element name as written: `button`, `div`, `RadixDialog.Content`. */
  readonly element: string;
  /** The `tai-*` classes the tag wears, followed through its names' declarations. */
  readonly classes: string[];
}

/**
 * Every tab stop in `files` that wears at least one `tai-*` class.
 *
 * A tab stop wearing none is skipped rather than reported: it is styled by
 * something outside the design system, and no rule in these sheets can give it a
 * ring. That is the one direction this derivation cannot speak to.
 */
export function tabStopsIn(files: readonly string[]): TabStop[] {
  const program = programOver(files);
  const checker = program.getTypeChecker();
  const stops: TabStop[] = [];
  for (const file of files) {
    if (extname(file) !== '.tsx') continue;
    const source = program.getSourceFile(file);
    if (source === undefined) throw new Error(`tabStopsIn: ${file} is not in the program`);
    const visit = (node: ts.Node): void => {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        tagDeclaresTab(node, checker)
      ) {
        const classes = taiClassesOf(node, checker);
        if (classes.length > 0) stops.push({ file, element: node.tagName.getText(), classes });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return stops;
}
