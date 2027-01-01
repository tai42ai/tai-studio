// The api-extractor report parser: turn the `ts` fence of a report into its public-API
// surface, a map from each declared or exported name to an entry holding that
// declaration's kind, export status and text in canonical form
// (scripts/api-canonical-text.mjs). scripts/api-surface-diff.mjs compares two such maps.
//
// Every top-level declaration in a report's `ts` fence becomes an entry, exported or
// not: an api-extractor report lists only declarations reachable from the public
// surface, so a non-exported schema const backing an exported `z.infer` alias is
// itself part of the contract and a change to it is a potential surface change.
// Bare re-export statements (`export { Foo }`, `export { Bar as Foo }`, `export
// type { Foo }`, `export * as ns from 'm'`) count too: api-extractor emits one for
// every symbol a package re-exports from a dependency, and those are public API
// exactly like a local declaration — dropping one removes a name consumers import.
// So do the default slots (`export default`, `export =`, and an inline `export
// default class Foo {}`). A wildcard `export * from 'm'` names no symbol at all, so
// no classification of it can be computed: it fails the gate rather than passing
// silently over whatever vanished behind it.
//
// Export status follows each block's own rule. At a module's top level a declaration
// is exported only when marked `export`. A namespace or `declare module "x"` whose
// block holds no export declaration or assignment exports every member; one whose
// block holds any (`export {}`, `export { x }`, `export *`, `export =`, `export
// default x`), wherever in the block, exports only the members marked `export`. An
// inline `export default` declaration is never exported under its own name. Every
// member of a global block is a global. A dotted namespace (`namespace A.B`) is the
// nested namespaces it stands for. The UMD name of `export as namespace L` is a slot
// of its own: dropped or renamed, it breaks the scripts that read `L`.
//
// A report the parser cannot read throws GateError: a report with no `ts` code fence, a
// name declared or exported twice (two declarations TypeScript merges into one symbol, a
// declaration and an `export { … }` of the same name, two default exports; only
// function overloads share a name), or a statement kind the parser does not model
// (anything but a declaration, an export, an `import … from` declaration, or text
// TypeScript could not parse; an `import x = …` is one). api-extractor can render lines
// TypeScript rejects (a bare `infer<S>`, for one); TypeScript then ends the declaration
// early and reads the rest of the line as separate statements, which the parser keeps as
// that declaration's unparsed text.

import ts from 'typescript';

import { literalAlternatives, modifiersOf, normalize } from './api-canonical-text.mjs';
import { fail } from './gate-error.mjs';

/**
 * One interface or class member: whether every declaration of it is optional, and each
 * declaration's normalized text mapped to the text as the report renders it.
 *
 * @typedef {{ optional: boolean, signatures: Map<string, string> }} Member
 */

/**
 * The kind of block a declaration sits in; the two module kinds are a report's top level.
 *
 * @typedef {'module' | 'umd-module' | 'namespace' | 'global' | 'ambient-module'} Block
 */

/**
 * What a declaration is compared by, per kind.
 *
 * @typedef {{ kind: 'interface', head: string, members: Map<string, Member> }} InterfaceShape
 * @typedef {{ kind: 'class', head: string, members: Map<string, Member> }} ClassShape
 * @typedef {{ kind: 'function', signatures: Map<string, string> }} FunctionShape
 * @typedef {{ kind: 'type', head: string, body: string, literals: Set<string> | null }} TypeShape
 * @typedef {{ kind: 'enum', constant: boolean, members: Map<string, string> }} EnumShape
 * @typedef {{ kind: 'namespace', block: Block, entries: Map<string, Entry> }} NamespaceShape
 * @typedef {{ kind: 'variable', keyword: string, text: string, raw: string }} VariableShape
 * @typedef {{ kind: 're-export' | 'umd-global' | 'unparsed', text: string }} TextShape
 * @typedef {{ kind: 'export-assignment', text: string, label?: string }} ExportAssignmentShape
 * @typedef {InterfaceShape | ClassShape | FunctionShape | TypeShape | EnumShape | NamespaceShape
 *   | VariableShape | TextShape | ExportAssignmentShape} Shape
 */

/** @typedef {Shape & { exported: boolean }} Entry */

/**
 * A stable key for an interface/class member. Named members key by their name;
 * the unnamed members (index/call/construct signatures, a class constructor) key by a
 * synthesized constant so their removal or change is compared rather than skipped.
 *
 * @param {ts.TypeElement | ts.ClassElement} member
 * @param {ts.SourceFile} sf
 */
function memberKey(member, sf) {
  if (member.name) return member.name.getText(sf);
  if (ts.isConstructorDeclaration(member)) return '[constructor]';
  if (ts.isIndexSignatureDeclaration(member)) return '[index signature]';
  if (ts.isCallSignatureDeclaration(member)) return '[call signature]';
  if (ts.isConstructSignatureDeclaration(member)) return '[construct signature]';
  return null;
}

/** @param {ts.TypeElement | ts.ClassElement} member */
const questionTokenOf = (member) =>
  ts.isPropertySignature(member) ||
  ts.isMethodSignature(member) ||
  ts.isPropertyDeclaration(member) ||
  ts.isMethodDeclaration(member)
    ? member.questionToken
    : undefined;

/**
 * A member's declaration text with its own optionality token ("?") removed, so a
 * required <-> optional flip does not read as a signature change. The flip is
 * classified from the separate `optional` flag; the signature carries everything
 * else (readonly, parameters, type). Only the member's OWN question token is
 * stripped — a "?" inside a parameter list or type is left intact.
 *
 * @param {ts.TypeElement | ts.ClassElement} member
 * @param {ts.SourceFile} sf
 */
function memberSignature(member, sf) {
  const text = member.getText(sf);
  const q = questionTokenOf(member);
  if (!q) return text;
  const base = member.getStart(sf);
  return text.slice(0, q.getStart(sf) - base) + text.slice(q.getEnd() - base);
}

/**
 * Members keyed by name (or synthesized signature key) -> { optional, signatures }.
 * signatures maps each optionality-stripped declaration text, normalized, to that
 * text as the report renders it (for the additive comparison, which parses it), so
 * overloaded methods keep every overload (like a top-level function); a member is
 * optional only when every declaration of it is optional.
 *
 * @param {ts.InterfaceDeclaration | ts.ClassDeclaration} node
 * @param {ts.SourceFile} sf
 * @returns {Map<string, Member>}
 */
function collectMembers(node, sf) {
  const map = new Map();
  for (const member of node.members) {
    const key = memberKey(member, sf);
    if (key === null) continue;
    const optional = Boolean(questionTokenOf(member));
    const entry = map.get(key) ?? { optional, signatures: new Map() };
    entry.optional = entry.optional && optional;
    const signature = memberSignature(member, sf);
    entry.signatures.set(normalize(signature), signature);
    map.set(key, entry);
  }
  return map;
}

/**
 * @param {ts.Node} node
 * @param {ts.SyntaxKind} kind
 */
const hasModifier = (node, kind) => modifiersOf(node).some((modifier) => modifier.kind === kind);

/**
 * Whether a declaration's name is an export of its scope (the module, or the
 * namespace it sits in). `export default` exports only the default slot, never the
 * name: `import { f }` of an `export default function f` fails. classifyEntries
 * judges this one flag for every kind of entry.
 *
 * @param {ts.Node} node
 */
const isExported = (node) =>
  hasModifier(node, ts.SyntaxKind.ExportKeyword) &&
  !hasModifier(node, ts.SyntaxKind.DefaultKeyword);

// The modifiers a declaration's compared text leaves out. `export` and `default` are
// its export status, judged once, apart, from the entry's `exported` flag and its
// default slot. `declare` changes nothing in a declaration file, where every
// declaration is ambient (`export default function f` cannot carry it at all, while
// the same function declared apart and exported by `export default f` does).
/** @type {Set<ts.SyntaxKind>} */
const UNCOMPARED_MODIFIERS = new Set([
  ts.SyntaxKind.ExportKeyword,
  ts.SyntaxKind.DefaultKeyword,
  ts.SyntaxKind.DeclareKeyword,
]);

/**
 * The first token of `text` at or after `pos`, whitespace and comments skipped.
 *
 * @param {string} text
 * @param {number} pos
 */
function tokenFrom(text, pos) {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    true,
    ts.LanguageVariant.Standard,
    text,
    undefined,
    pos,
  );
  scanner.scan();
  return { start: scanner.getTokenStart(), text: scanner.getTokenText() };
}

/**
 * A declaration's source text from just after its leading run of uncompared
 * modifiers up to `end`: the text it is compared by.
 *
 * @param {ts.Node} node
 * @param {ts.SourceFile} sf
 * @param {number} [end]
 */
function comparedText(node, sf, end = node.end) {
  let start = node.getStart(sf);
  for (const modifier of modifiersOf(node)) {
    if (!UNCOMPARED_MODIFIERS.has(modifier.kind)) break;
    start = tokenFrom(sf.text, modifier.end).start;
  }
  return sf.text.slice(start, end);
}

/**
 * An interface or class declaration with its member list emptied — its modifiers
 * other than `export`/`default`/`declare`, name, type parameters and heritage clauses
 * (`abstract class C<T> extends B implements I {}`) — so a change to any of them is
 * judged apart from the members.
 *
 * @param {ts.InterfaceDeclaration | ts.ClassDeclaration} node
 * @param {ts.SourceFile} sf
 */
const declarationHead = (node, sf) => `${comparedText(node, sf, node.members.pos)}}`;

/**
 * @param {ts.EnumDeclaration} node
 * @param {ts.SourceFile} sf
 * @returns {Map<string, string>}
 */
function enumMembers(node, sf) {
  const map = new Map();
  for (const member of node.members)
    map.set(member.name.getText(sf), normalize(member.getText(sf)));
  return map;
}

/**
 * The re-export's source module rendered for an entry's text, or '' when the
 * statement re-exports a local symbol (api-extractor's usual form: it declares the
 * symbol above and re-exports it bare). Carrying the module means re-pointing an
 * exported name at a DIFFERENT package reads as a change instead of a no-op.
 *
 * @param {ts.ExportDeclaration} node
 * @param {ts.SourceFile} sf
 */
function moduleSuffix(node, sf) {
  return node.moduleSpecifier ? ` from ${normalize(node.moduleSpecifier.getText(sf))}` : '';
}

/**
 * The named shapes of one `export ... ` statement.
 *
 *   * `export { Foo }` / `export { Bar as Foo }` / `export type { Foo }` [from 'm']
 *     — keyed by the EXPORTED name (what a consumer imports); the text carries the
 *     local symbol behind it, the type-only flag and the source module, so
 *     re-pointing a name at a different symbol or package, or narrowing a value
 *     export to type-only, is a change rather than a silent no-op.
 *   * `export * as ns from 'm'` — names one symbol (`ns`), keyed by it.
 *   * `export * from 'm'` — names NO symbol: the set of exports it carries cannot be
 *     computed from the report, so a name silently vanishing behind it would pass the
 *     gate. The gate never passes on a classification it could not compute, so this
 *     fails LOUDLY instead.
 *
 * @param {ts.ExportDeclaration} node
 * @param {ts.SourceFile} sf
 * @returns {[string, Shape][]}
 */
function reExportShapes(node, sf) {
  if (!node.exportClause) {
    fail(
      `report ${sf.fileName} has an unclassifiable \`export *${moduleSuffix(node, sf)}\`: it names no symbol, ` +
        'so the gate cannot tell whether an export disappeared behind it. Enumerate the exports explicitly ' +
        '(`export { A, B } from ...`).',
    );
  }
  if (ts.isNamespaceExport(node.exportClause)) {
    const text = `${node.isTypeOnly ? 'type ' : ''}*${moduleSuffix(node, sf)}`;
    return [[node.exportClause.name.getText(sf), { kind: 're-export', text }]];
  }
  return node.exportClause.elements.map((spec) => {
    const local = (spec.propertyName ?? spec.name).getText(sf);
    const typeOnly = node.isTypeOnly || spec.isTypeOnly;
    const text = `${typeOnly ? 'type ' : ''}${local}${moduleSuffix(node, sf)}`;
    return [spec.name.getText(sf), { kind: 're-export', text }];
  });
}

/**
 * Whether a statement is a declaration that carries `export default` inline
 * (`export default class Foo {}`, `export default function foo() {}`).
 *
 * @param {ts.Statement} node
 * @returns {node is ts.FunctionDeclaration | ts.ClassDeclaration | ts.InterfaceDeclaration}
 */
const isDefaultDeclaration = (node) =>
  (ts.isFunctionDeclaration(node) ||
    ts.isClassDeclaration(node) ||
    ts.isInterfaceDeclaration(node)) &&
  hasModifier(node, ts.SyntaxKind.DefaultKeyword);

/**
 * A module declaration's entry: the kind of block it opens — 'global' for
 * `declare global` (and a `global` block inside an augmentation), 'ambient-module'
 * for `declare module "x"`, else 'namespace' — and its members. A dotted namespace
 * (`namespace A.B {}`) parses as `A` whose body is the declaration `B`, so `B` is A's
 * one member, exported as the dotted name makes it. Every member of a global block
 * is a global, so reachable. A namespace or `declare module "x"` whose block holds no
 * export declaration or assignment exports every member; one whose block holds any
 * (`export {}`, `export { x }`, `export *`, `export =`, `export default x`), wherever
 * in the block, exports only the members marked `export`.
 *
 * @param {ts.ModuleDeclaration} node
 * @param {ts.SourceFile} sf
 * @returns {NamespaceShape}
 */
function namespaceEntry(node, sf) {
  const block =
    node.flags & ts.NodeFlags.GlobalAugmentation
      ? 'global'
      : ts.isStringLiteral(node.name)
        ? 'ambient-module'
        : 'namespace';
  const body = node.body;
  if (body && ts.isModuleDeclaration(body)) {
    const inner = { ...namespaceEntry(body, sf), exported: true };
    return { kind: 'namespace', block, entries: new Map([[body.name.getText(sf), inner]]) };
  }
  const statements = body && ts.isModuleBlock(body) ? body.statements : [];
  const implicitExport =
    block === 'global' ||
    !statements.some(
      (statement) => ts.isExportDeclaration(statement) || ts.isExportAssignment(statement),
    );
  return { kind: 'namespace', block, entries: collectEntries(statements, sf, implicitExport) };
}

/**
 * @param {ts.TypeAliasDeclaration} node
 * @param {ts.SourceFile} sf
 * @returns {TypeShape}
 */
function typeAliasShape(node, sf) {
  // The alias split in two, each still a statement TypeScript parses: its head
  // (name and type parameters, its type replaced by `unknown`) and its body (its
  // type, under the bare name), so each is judged once and on its own.
  return {
    kind: 'type',
    head: `${comparedText(node, sf, node.type.getFullStart())} unknown;`,
    body: `type ${node.name.text} = ${sf.text.slice(node.type.getStart(sf), node.end)}`,
    literals: literalAlternatives(node.type, sf),
  };
}

/**
 * @param {ts.VariableStatement} node
 * @param {ts.SourceFile} sf
 * @returns {[string, VariableShape][]}
 */
function variableShapes(node, sf) {
  // The declaration keyword (`const`, `let`, `var`) is not part of a declarator's
  // text, so it is kept apart and judged on its own.
  const keyword = tokenFrom(sf.text, node.declarationList.getStart(sf)).text;
  return node.declarationList.declarations.map((decl) => {
    const raw = decl.getText(sf);
    return [decl.name.getText(sf), { kind: 'variable', keyword, text: normalize(raw), raw }];
  });
}

/**
 * The names a statement declares or exports, each with the shape it is compared by, or
 * null for a statement that is none of these: a function (its overloads share one name),
 * an anonymous class, or a statement that declares nothing.
 *
 * @param {ts.Statement} node
 * @param {ts.SourceFile} sf
 * @returns {[string, Shape][] | null}
 */
function namedShapes(node, sf) {
  if (ts.isInterfaceDeclaration(node)) {
    const head = declarationHead(node, sf);
    return [[node.name.text, { kind: 'interface', head, members: collectMembers(node, sf) }]];
  }
  if (ts.isClassDeclaration(node) && node.name) {
    const head = declarationHead(node, sf);
    return [[node.name.text, { kind: 'class', head, members: collectMembers(node, sf) }]];
  }
  if (ts.isTypeAliasDeclaration(node)) return [[node.name.text, typeAliasShape(node, sf)]];
  if (ts.isEnumDeclaration(node)) {
    const constant = hasModifier(node, ts.SyntaxKind.ConstKeyword);
    return [[node.name.text, { kind: 'enum', constant, members: enumMembers(node, sf) }]];
  }
  if (ts.isModuleDeclaration(node)) return [[node.name.getText(sf), namespaceEntry(node, sf)]];
  if (ts.isVariableStatement(node)) return variableShapes(node, sf);
  if (ts.isExportDeclaration(node)) return reExportShapes(node, sf);
  if (ts.isExportAssignment(node)) {
    // `export default Foo` / `export = Foo`. Each is a single consumable slot, so
    // it is keyed by the slot (not by the symbol behind it): dropping the default
    // export breaks every `import Foo from '<pkg>'`, and swapping `export default`
    // for `export =` reads as one slot removed and another added — both breaking.
    const text = normalize(node.expression.getText(sf));
    return [
      [node.isExportEquals ? 'export=' : 'export default', { kind: 'export-assignment', text }],
    ];
  }
  if (ts.isNamespaceExportDeclaration(node)) {
    // `export as namespace L`: scripts reach the module as the global `L`, so the
    // name is a slot like a default export — dropped or renamed, it breaks them.
    return [['export as namespace', { kind: 'umd-global', text: node.name.text }]];
  }
  return null;
}

/**
 * Whether the names a statement yields are exported: a declaration's by its own `export`
 * modifier or by its block's implicit export (never an inline `export default`
 * declaration's own name), a re-export's, export assignment's or UMD name's always.
 *
 * @param {ts.Statement} node
 * @param {boolean} implicitExport
 */
const exportsItsNames = (node, implicitExport) =>
  (implicitExport && !hasModifier(node, ts.SyntaxKind.DefaultKeyword)) ||
  isExported(node) ||
  ts.isExportDeclaration(node) ||
  ts.isExportAssignment(node) ||
  ts.isNamespaceExportDeclaration(node);

/**
 * What a shape is called in the duplicate-name message: its label where its kind alone
 * does not say what it is (an inline default declaration's slot).
 *
 * @param {Shape} shape
 */
const describedAs = (shape) =>
  (shape.kind === 'export-assignment' ? shape.label : undefined) ?? shape.kind;

/** The entries of one block, each name put once. */
class BlockEntries {
  /** @type {Map<string, Entry>} */
  entries = new Map();

  /**
   * The name the latest declaration put and its entry, which an unparsed fragment
   * belongs to.
   *
   * @type {{ name: string, entry: Entry } | null}
   */
  #last = null;

  /** @param {string} reportName */
  constructor(reportName) {
    this.reportName = reportName;
  }

  /**
   * @param {string} name
   * @param {Shape} shape
   * @param {boolean} exported
   */
  put(name, shape, exported) {
    const existing = this.entries.get(name);
    if (existing) {
      fail(
        `report ${this.reportName} declares or exports the name "${name}" twice ` +
          `(${describedAs(existing)} and ${describedAs(shape)}). The gate ` +
          'keys each name to one entry, so it cannot classify this name.',
      );
    }
    const entry = { ...shape, exported };
    this.entries.set(name, entry);
    this.#last = { name, entry };
  }

  /**
   * A function overload joins the entry its name's first overload put, keyed by
   * normalized text so a genuinely-unchanged overload matches exactly; the raw
   * multi-line text is kept for the additive-superset comparison. TypeScript requires
   * every overload to agree on `export`, so the first one's flag holds for all.
   *
   * @param {string} name
   * @param {string} text
   * @param {boolean} exported
   */
  putOverload(name, text, exported) {
    const overloads = this.entries.get(name);
    if (overloads?.kind === 'function') {
      overloads.signatures.set(normalize(text), text);
      this.#last = { name, entry: overloads };
    } else {
      this.put(
        name,
        { kind: 'function', signatures: new Map([[normalize(text), text]]) },
        exported,
      );
    }
  }

  /**
   * The default SLOT of an inline `export default` declaration, the name consumers
   * import it by: an export even though the declaration's own name is not. It records
   * the name it points at, exactly as `export default <name>` does, so moving between
   * the two forms is no change and only a re-point or a drop is. The overloads of an
   * anonymous default function have no name to be judged under, so they are the slot's
   * overloads; those of a named one put the slot once. Any other anonymous default
   * declaration has no name to point at, so its whole text is the slot's identity — any
   * change to it reads as a change of the default export.
   *
   * @param {ts.FunctionDeclaration | ts.ClassDeclaration | ts.InterfaceDeclaration} node
   * @param {ts.SourceFile} sf
   */
  putDefaultSlot(node, sf) {
    const name = 'export default';
    if (ts.isFunctionDeclaration(node) && !node.name) {
      this.putOverload(name, comparedText(node, sf), true);
      return;
    }
    const text = node.name
      ? node.name.getText(sf)
      : `${ts.SyntaxKind[node.kind]} ${normalize(node.getText(sf))}`;
    if (!ts.isFunctionDeclaration(node)) {
      const label = ts.isClassDeclaration(node) ? 'default class' : 'default interface';
      this.put(name, { kind: 'export-assignment', label, text }, true);
      return;
    }
    // A further overload of a named default function finds the slot its first put.
    const label = 'default function';
    const slot = this.entries.get(name);
    if (slot?.kind === 'export-assignment' && slot.label === label && slot.text === text) return;
    this.put(name, { kind: 'export-assignment', label, text }, true);
  }

  /**
   * Text TypeScript could not parse, kept beside the declaration it broke off from,
   * every piece after one declaration joined into one entry.
   *
   * @param {string} text
   */
  putUnparsed(text) {
    if (this.#last === null)
      fail(`report ${this.reportName} opens a block with text TypeScript could not parse.`);
    const name = `${this.#last.name} (text TypeScript could not parse)`;
    const fragment = this.entries.get(name);
    if (fragment?.kind === 'unparsed') fragment.text = `${fragment.text} ${text}`;
    else this.entries.set(name, { kind: 'unparsed', text, exported: this.#last.entry.exported });
  }
}

/**
 * Parse a list of declarations into a map of symbol name -> entry, exported or not
 * (every declaration in an api-extractor report is reachable from the public
 * surface, so a non-exported one is part of the contract). Each entry carries its
 * kind plus, for the shapes semver cares about, the structure that classification
 * compares; a namespace recurses into its own members. Each name holds ONE
 * declaration — api-extractor suffixes `_2` to keep distinct symbols apart — with
 * function overloads the only declarations that share a name (one entry, one
 * signature each, the overloads of an inline default function likewise sharing the
 * default slot). A name declared or exported twice — two declarations TypeScript
 * merges into one symbol (an interface and a namespace, two interfaces), a
 * declaration and an `export { … }` of the same name, two default exports — fails
 * the gate: the map keys each name to one entry, and keeping either one would pass
 * whatever changed in the other. `implicitExport` marks a block that exports every
 * member whatever its modifiers (see namespaceEntry).
 *
 * Statements a declaration file holds and the diff does not judge one by one: an
 * `import … from` declaration only names a dependency, whose types reach the surface
 * through the declarations that use them (an `import x = …` is not skipped: it fails
 * the gate below). An expression or empty statement has no meaning in a
 * declaration file and appears only where TypeScript rejected a line and recovered
 * mid-declaration (a bare `infer<S>`), so its text is kept as a "(text TypeScript
 * could not parse)" entry after the declaration it broke off from (every piece after
 * one declaration joined into one entry), and that text added, dropped or changed
 * reads as breaking. Any other statement kind fails the gate.
 *
 * @param {readonly ts.Statement[]} statements
 * @param {ts.SourceFile} sf
 * @param {boolean} [implicitExport]
 */
function collectEntries(statements, sf, implicitExport = false) {
  const block = new BlockEntries(sf.fileName);
  for (const node of statements) {
    const exported = exportsItsNames(node, implicitExport);
    // An inline `export default` puts its slot here; the declaration itself, where it has
    // a name, is classified under that name below.
    const fillsDefaultSlot = isDefaultDeclaration(node);
    if (fillsDefaultSlot) block.putDefaultSlot(node, sf);
    const shapes = namedShapes(node, sf);
    if (shapes !== null) {
      for (const [name, shape] of shapes) block.put(name, shape, exported);
    } else if (ts.isFunctionDeclaration(node) && node.name) {
      block.putOverload(node.name.text, comparedText(node, sf), exported);
    } else if (ts.isExpressionStatement(node) || ts.isEmptyStatement(node)) {
      block.putUnparsed(normalize(node.getText(sf)));
    } else if (!fillsDefaultSlot && !ts.isImportDeclaration(node)) {
      fail(
        `report ${sf.fileName} holds a ${ts.SyntaxKind[node.kind]} statement, which the ` +
          'gate does not model, so it cannot classify the report.',
      );
    }
  }
  return block.entries;
}

/**
 * @param {string} name
 * @param {string} source
 */
function parseReport(name, source) {
  const body = source.match(/```ts\n([\s\S]*?)\n```/)?.[1];
  if (body === undefined) fail(`report ${name} has no \`\`\`ts code fence`);
  const sf = ts.createSourceFile(name, body, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  return collectEntries(sf.statements, sf);
}

export { parseReport };
