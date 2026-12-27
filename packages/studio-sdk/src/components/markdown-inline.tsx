/**
 * The inline grammar for `Markdown`: locating code spans, links, images, strong
 * and emphasis runs, and resolving them to escaped React nodes. Code spans and link
 * addresses are found in one pass each, and a single forward-only cursor over the rest
 * keeps the whole linear; a link is admitted only when
 * `safeHttpUrl` accepts it, and an image contributes its `alt` text alone.
 */
import type { ReactNode } from 'react';

import { safeHttpUrl } from './primitives';

// Character predicates, so the `\S` and letter classes decide flanking exactly — a
// non-breaking space is whitespace, an underscore a word character — rather than an
// open-coded test getting those edges wrong. A word character is an underscore or a letter,
// mark or digit of any script; one outside the basic plane takes two units, so the two word
// tests read a slice of two.
const NON_SPACE = /\S/;
const WORD_AT_START = /^[\p{L}\p{M}\p{N}_]/u;
const WORD_AT_END = /[\p{L}\p{M}\p{N}_]$/u;

function wordStartsAt(text: string, j: number): boolean {
  return WORD_AT_START.test(text.slice(j, j + 2));
}

function wordEndsAt(text: string, j: number): boolean {
  return WORD_AT_END.test(text.slice(Math.max(0, j - 2), j));
}

/** Inline code: its literal, unparsed content and its whole length, backticks included. */
interface CodeSpan {
  readonly content: string;
  readonly length: number;
}

/**
 * The code spans of `text` by where they start: a run of backticks opens one that the next
 * run of the same length on its line closes; a run no other closes is text.
 */
function findCodeSpans(text: string): ReadonlyMap<number, CodeSpan> {
  const spans = new Map<number, CodeSpan>();
  const runOrBreak = /`+|\n/g;
  const runs: { readonly index: number; readonly length: number; readonly line: number }[] = [];
  let line = 0;
  for (let match = runOrBreak.exec(text); match !== null; match = runOrBreak.exec(text)) {
    if (match[0] === '\n') line += 1;
    else runs.push({ index: match.index, length: match[0].length, line });
  }

  // Each run's closer, read from the end: the nearest later run of its length.
  const closers: (number | undefined)[] = [];
  const nearest = new Map<number, number>();
  for (let r = runs.length - 1; r >= 0; r -= 1) {
    const length = runs[r]?.length ?? 0;
    closers[r] = nearest.get(length);
    nearest.set(length, r);
  }

  for (let r = 0; r < runs.length; r += 1) {
    const open = runs[r];
    const closer = closers[r];
    const close = closer === undefined ? undefined : runs[closer];
    if (open === undefined || closer === undefined || close?.line !== open.line) continue;
    spans.set(open.index, {
      content: text.slice(open.index + open.length, close.index),
      length: close.index + close.length - open.index,
    });
    r = closer;
  }
  return spans;
}

/** What stands for each character of a code span: no marker, no space and no word character. */
const BLANK = '\u0000';

/** `text` with its code spans blanked out, every other character at its place. */
function blankCode(text: string, spans: ReadonlyMap<number, CodeSpan>): string {
  if (spans.size === 0) return text;
  let blanked = '';
  let pos = 0;
  for (const [index, { length }] of spans) {
    blanked += text.slice(pos, index) + BLANK.repeat(length);
    pos = index + length;
  }
  return blanked + text.slice(pos);
}

/**
 * Where the address after each `(` ends, from the first `](` on, by where the `(` stands: at the `)` that balances
 * it, or, where none does, at the first `)`; no address holds a space. A `(` with neither has
 * no entry.
 */
function findAddressEnds(text: string): ReadonlyMap<number, number> {
  const ends = new Map<number, number>();
  const first = text.indexOf('](');
  if (first === -1) return ends;

  let open: number[] = [];
  let withoutEnd: number[] = [];
  for (let j = first + 1; j < text.length; j += 1) {
    const ch = text[j] ?? '';
    if (ch === '(') {
      open.push(j);
      withoutEnd.push(j);
    } else if (ch === ')') {
      for (const start of withoutEnd) ends.set(start, j);
      withoutEnd = [];
      const balanced = open.pop();
      if (balanced !== undefined) ends.set(balanced, j);
    } else if (!NON_SPACE.test(ch)) {
      open = [];
      withoutEnd = [];
    }
  }
  return ends;
}

/** A text, and what one pass each over it found for the rules to read. */
interface InlineSource {
  readonly text: string;
  readonly codeSpans: ReadonlyMap<number, CodeSpan>;
  /** `text` with its code spans blanked out: markers and brackets are looked for in this. */
  readonly blanked: string;
  /** See {@link findAddressEnds}. */
  readonly addressEnds: ReadonlyMap<number, number>;
}

function readInline(text: string): InlineSource {
  const codeSpans = findCodeSpans(text);
  const blanked = blankCode(text, codeSpans);
  return { text, codeSpans, blanked, addressEnds: findAddressEnds(blanked) };
}

// Emphasis runs carry CommonMark flanking: the opening marker must be followed by
// a non-space and the closing marker preceded by a non-space, so spaced prose like
// `w * h * d` is left literal. An `_` marker is additionally barred from touching a
// word character on its outer side, so intraword underscores (`user_id_field`,
// `a__proto__b`) never open or close a run; `*` keeps working everywhere.

/** A resolved emphasis or strong run: where it sits and the text between its markers. */
interface EmphasisSpan {
  readonly index: number;
  readonly length: number;
  readonly content: string;
}

/**
 * Whether the marker ending at `j` closes the pending `opener`: at least one body
 * character in, preceded by a non-space (and, for `_`, not followed by a word
 * character on its outer edge).
 */
function isEmphasisCloser(
  text: string,
  j: number,
  opener: number,
  m: number,
  underscore: boolean,
): boolean {
  return (
    opener !== -1 &&
    j >= opener + m + 1 &&
    NON_SPACE.test(text[j - 1] ?? '') &&
    (!underscore || !wordStartsAt(text, j + m))
  );
}

/**
 * Whether the marker at `j` opens a run: no opener pending, followed by a
 * non-space (and, for `_`, not abutting a word character on its left).
 */
function isEmphasisOpener(
  text: string,
  j: number,
  opener: number,
  m: number,
  underscore: boolean,
): boolean {
  return (
    opener === -1 &&
    j + m < text.length &&
    NON_SPACE.test(text[j + m] ?? '') &&
    (!underscore || !wordEndsAt(text, j))
  );
}

/**
 * The earliest run delimited by `marker` (`**`, `__`, `*` or `_`) at or after
 * `from`. Walks once, holding one pending opener per line and closing it at the
 * first marker a non-space away (and, for `_`, not abutting a word character on
 * its outer edges). One pending opener per line reproduces the leftmost lazy
 * match, quirks and all (`***a***` yields `***a**`, and `**a*` matches none); a
 * newline drops the opener. A marker inside a code span is none. O(1) per character.
 */
function findEmphasisSpan(
  { text, blanked }: InlineSource,
  from: number,
  marker: string,
): EmphasisSpan | null {
  const m = marker.length;
  const mark = marker[0];
  const underscore = mark === '_';
  let opener = -1;
  for (let j = from; j + m <= blanked.length; j += 1) {
    const ch = blanked[j];
    if (ch === '\n') {
      opener = -1;
      continue;
    }
    if (ch !== mark || (m === 2 && blanked[j + 1] !== mark)) continue;
    if (isEmphasisCloser(blanked, j, opener, m, underscore)) {
      return { index: opener, length: j + m - opener, content: text.slice(opener + m, j) };
    }
    if (isEmphasisOpener(blanked, j, opener, m, underscore)) opener = j;
  }
  return null;
}

/** A resolved link or image: its label/alt `content` and its destination `extra`. */
interface BracketedSpan {
  readonly index: number;
  readonly length: number;
  readonly content: string;
  readonly extra: string;
}

/**
 * The earliest `[label](address)` (or, when `image`, `![alt](address)`) at or after
 * `from`. A label runs from `[` to the first `]`; a link needs a non-empty label,
 * an image admits an empty one. Linear: each `[` candidate reuses a forward-only
 * `]` pointer, and an address's end is looked up.
 */
function findBracketed(
  { text, blanked, addressEnds }: InlineSource,
  from: number,
  image: boolean,
): BracketedSpan | null {
  let close = -1;
  for (
    let bracket = blanked.indexOf('[', from);
    bracket !== -1;
    bracket = blanked.indexOf('[', bracket + 1)
  ) {
    // An image opens at the `!` immediately before its `[`.
    const start = image ? bracket - 1 : bracket;
    if (image && (start < from || blanked[start] !== '!')) continue;
    if (close < bracket + 1) close = blanked.indexOf(']', bracket + 1);
    if (close === -1) return null;
    const address = close + 2;
    const end = addressEnds.get(close + 1);
    if (end === undefined || end === address || (!image && close === bracket + 1)) continue;
    return {
      index: start,
      length: end + 1 - start,
      content: text.slice(bracket + 1, close),
      extra: text.slice(address, end),
    };
  }
  return null;
}

type InlineKind = 'code' | 'image' | 'link' | 'strong' | 'emphasis';

/** An inline construct located at an absolute `index`, ready to render. */
interface InlineFound {
  readonly kind: InlineKind;
  readonly index: number;
  readonly length: number;
  /** Inline code text, image alt, link label, or emphasis/strong body. */
  readonly content: string;
  /** A link's or image's destination. */
  readonly extra?: string;
}

/** Inline code at or after `from`. */
function findCode({ text, codeSpans }: InlineSource, from: number): InlineFound | null {
  if (codeSpans.size === 0) return null;
  for (let index = text.indexOf('`', from); index !== -1; index = text.indexOf('`', index + 1)) {
    const span = codeSpans.get(index);
    if (span !== undefined) return { kind: 'code', index, ...span };
  }
  return null;
}

interface InlineRule {
  readonly kind: InlineKind;
  readonly find: (source: InlineSource, from: number) => InlineFound | null;
}

/** Tags an emphasis span with its element kind, or passes `null` through. */
function asFound(kind: InlineKind, span: EmphasisSpan | null): InlineFound | null {
  return span === null
    ? null
    : { kind, index: span.index, length: span.length, content: span.content };
}

/**
 * Inline constructs in tie-break order at a shared position: code, image, link,
 * strong, emphasis — so `**` reads as one strong span, not two emphasis markers.
 * Strong and emphasis are split per marker (`**`/`__`, `*`/`_`) so each marker
 * caches its own exhaustion and the pass stays linear; star precedes underscore.
 */
const INLINE_RULES: readonly InlineRule[] = [
  { kind: 'code', find: findCode },
  {
    kind: 'image',
    find: (source, from) => {
      const span = findBracketed(source, from, true);
      return span === null ? null : { kind: 'image', ...span };
    },
  },
  {
    kind: 'link',
    find: (source, from) => {
      const span = findBracketed(source, from, false);
      return span === null ? null : { kind: 'link', ...span };
    },
  },
  {
    kind: 'strong',
    find: (source, from) => asFound('strong', findEmphasisSpan(source, from, '**')),
  },
  {
    kind: 'strong',
    find: (source, from) => asFound('strong', findEmphasisSpan(source, from, '__')),
  },
  {
    kind: 'emphasis',
    find: (source, from) => asFound('emphasis', findEmphasisSpan(source, from, '*')),
  },
  {
    kind: 'emphasis',
    find: (source, from) => asFound('emphasis', findEmphasisSpan(source, from, '_')),
  },
];

/**
 * Resolves inline markup to React nodes. A cursor walks the text once; each rule
 * caches its earliest match at or after the cursor and is rescanned only when the
 * cursor passes that match, so the rules' rescans cover disjoint forward ranges
 * and the pass is linear. Plain runs are pushed as text children that React
 * escapes; a link is admitted only when `safeHttpUrl` accepts it, and an image
 * contributes its `alt` text alone.
 */
export function renderInline(text: string, keyBase: string): ReactNode[] {
  const source = readInline(text);
  const nodes: ReactNode[] = [];
  // Per rule: `undefined` not yet scanned, `null` no match through the end
  // (final), otherwise the pending match to reuse until the cursor passes it.
  const cache: (InlineFound | null | undefined)[] = INLINE_RULES.map(() => undefined);
  let pos = 0;

  while (pos < text.length) {
    let best: InlineFound | null = null;
    for (const [r, rule] of INLINE_RULES.entries()) {
      let hit = cache[r];
      if (hit === undefined || (hit !== null && hit.index < pos)) {
        hit = rule.find(source, pos);
        cache[r] = hit;
      }
      if (hit !== null && (best === null || hit.index < best.index)) {
        best = hit;
      }
    }
    if (best === null) {
      nodes.push(text.slice(pos));
      break;
    }
    if (best.index > pos) {
      nodes.push(text.slice(pos, best.index));
    }
    nodes.push(renderInlineMatch(best, `${keyBase}-${String(best.index)}`));
    pos = best.index + best.length;
  }

  return nodes;
}

/**
 * Test-only entry point to the inline scanner. Resolves inline markup to React
 * nodes exactly as `renderInline` does, but without mounting or serializing a
 * DOM, so a test can time the scan itself in isolation from render cost. Not part
 * of the public API.
 */
export function scanInline(text: string): ReactNode[] {
  return renderInline(text, 'k');
}

function renderInlineMatch(found: InlineFound, key: string): ReactNode {
  switch (found.kind) {
    case 'code':
      return <code key={key}>{found.content}</code>;
    case 'image':
      // Images are not rendered: the alt text is all that survives, and no URL
      // is fetched.
      return found.content;
    case 'link': {
      const url = safeHttpUrl(found.extra ?? '');
      const children = renderInline(found.content, `${key}-t`);
      if (url === undefined) {
        // A destination that is not an absolute http(s) URL never becomes a live
        // anchor: the display text is rendered as plain text.
        return <span key={key}>{children}</span>;
      }
      return (
        <a key={key} href={url} target="_blank" rel="noopener noreferrer external">
          {children}
        </a>
      );
    }
    case 'strong':
      return <strong key={key}>{renderInline(found.content, `${key}-t`)}</strong>;
    case 'emphasis':
      return <em key={key}>{renderInline(found.content, `${key}-t`)}</em>;
  }
}
