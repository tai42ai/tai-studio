/**
 * The block grammar for `Markdown`: folds markdown source into an ordered list of
 * blocks. Pure and total — any string parses, and text that matches no block
 * construct becomes a paragraph rather than being discarded.
 */

/** The heading levels ATX syntax can express, `#` through `######`. */
export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/** A parsed block. Inline markup inside `text` is resolved at render time. */
export type MarkdownBlock =
  | { readonly type: 'heading'; readonly level: HeadingLevel; readonly text: string }
  | { readonly type: 'paragraph'; readonly text: string }
  | { readonly type: 'code'; readonly language: string | undefined; readonly code: string }
  | {
      readonly type: 'list';
      readonly ordered: boolean;
      readonly items: readonly string[];
      /** The first item's number on an ordered list, so the render can offset `<ol start>`. */
      readonly start?: number;
    }
  | { readonly type: 'blockquote'; readonly children: readonly MarkdownBlock[] }
  | { readonly type: 'thematicBreak' };

/** A fenced code block. */
type CodeFence = Extract<MarkdownBlock, { type: 'code' }>;

const BLANK = /^[ \t]*$/;
/**
 * A fence opener, at any indent: three-or-more backticks or tildes, then an info string. A
 * backtick fence's holds no backtick, so a line with backticks at both ends is inline code.
 */
const FENCE_OPEN = /^[ \t]*(?:(`{3,})([^`]*)|(~{3,})(.*))$/;
/**
 * An ATX heading: 1–6 hashes, a required space, then text. A closing hash run is
 * stripped only when whitespace separates it from the content, so `# C#` keeps
 * its literal `C#`.
 */
const HEADING = /^[ \t]{0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
/** A thematic break: three-or-more `-`, `*` or `_`, spaces allowed between. */
const THEMATIC_BREAK = /^[ \t]{0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
/** A blockquote line: a `>` marker and its (optionally space-prefixed) content. */
const BLOCKQUOTE = /^[ \t]{0,3}>[ \t]?(.*)$/;
/** An unordered list item: a `-`, `*` or `+` bullet, a space, then content. */
const UNORDERED_ITEM = /^[ \t]*[-*+][ \t]+(.*)$/;
/** An ordered list item: a start number, a `.` or `)` delimiter, a space, then content. */
const ORDERED_ITEM = /^[ \t]*(\d{1,9})[.)][ \t]+(.*)$/;

/** How deep quotes nest; past it a quote mark is text, so no input can nest without end. */
export const MAX_QUOTE_DEPTH = 16;

/** Whether a line at `depth` quotes in opens or goes on with a further quote, and its content. */
function matchQuote(line: string, depth: number): RegExpExecArray | null {
  return depth < MAX_QUOTE_DEPTH ? BLOCKQUOTE.exec(line) : null;
}

/** The columns a tab moves to the next stop of. */
const TAB_STOP = 4;

/** A line's leading spaces and tabs, no further than `limit` columns: how many, and how wide. */
function leadingSpace(
  line: string,
  limit = Number.POSITIVE_INFINITY,
): { readonly length: number; readonly columns: number } {
  let length = 0;
  let columns = 0;
  for (; line[length] === ' ' || line[length] === '\t'; length += 1) {
    const next = line[length] === ' ' ? columns + 1 : columns + TAB_STOP - (columns % TAB_STOP);
    if (next > limit) break;
    columns = next;
  }
  return { length, columns };
}

/** True when a line starts a block that interrupts an open paragraph. */
function startsBlock(line: string, depth: number): boolean {
  return (
    FENCE_OPEN.test(line) ||
    HEADING.test(line) ||
    THEMATIC_BREAK.test(line) ||
    matchQuote(line, depth) !== null ||
    UNORDERED_ITEM.test(line) ||
    ORDERED_ITEM.test(line)
  );
}

/**
 * The test of a line that closes the fence `marker` opened `indent` columns in: the same
 * marker character, at least as long as the opener, alone on its line and at most three
 * columns further in; a fence past that is part of the code. A source that never closes its
 * fence takes the rest of the document as code — the same run-to-end rule CommonMark
 * applies — rather than silently dropping the block.
 */
function fenceCloser(marker: string, indent: number): (line: string) => boolean {
  const char = marker.startsWith('`') ? '`' : '~';
  const fence = new RegExp(`^[ \\t]*${char}{${String(marker.length)},}[ \\t]*$`);
  return (line) => fence.test(line) && leadingSpace(line).columns <= indent + 3;
}

/** One parsed block and the line index the parse advanced past. */
interface ParseStep {
  readonly block: MarkdownBlock;
  readonly next: number;
}

/** The lines of a fenced block's code, and the line index past its end. */
interface FenceBody {
  readonly code: string;
  readonly next: number;
}

/**
 * The code of the fence that `fence` opened `indent` columns in on line `i`: up to its closing
 * fence, or the end of what holds it — the document, or the list item whose content starts at
 * column `content`, which a line further out ends. Each line loses up to `indent` columns.
 */
function readFence(
  lines: readonly string[],
  i: number,
  fence: RegExpExecArray,
  indent: number,
  content: number,
): FenceBody {
  const closes = fenceCloser(fence[1] ?? fence[3] ?? '', indent);
  const body: string[] = [];
  let j = i + 1;
  for (; j < lines.length; j += 1) {
    const next = lines[j] ?? '';
    if (!BLANK.test(next) && leadingSpace(next).columns < content) break;
    if (closes(next)) {
      j += 1;
      break;
    }
    body.push(next.slice(leadingSpace(next, indent).length));
  }
  return { code: body.join('\n'), next: j };
}

/** The code block that `fence` opened over `code`. */
function codeBlock(fence: RegExpExecArray, code: string): CodeFence {
  const info = (fence[2] ?? fence[4] ?? '').trim();
  return { type: 'code', language: info.length > 0 ? info : undefined, code };
}

/** A fenced code block; runs to its closing fence or the end of the document. */
function parseFence(lines: readonly string[], i: number): ParseStep | null {
  const line = lines[i] ?? '';
  const fence = FENCE_OPEN.exec(line);
  if (fence === null) return null;
  const { code, next } = readFence(lines, i, fence, leadingSpace(line).columns, 0);
  return { block: codeBlock(fence, code), next };
}

/**
 * The code block a list item's text holds, or `null` for a text without one. An item that opens
 * with a fence is that fence's line, a newline and the code; any other item is a single line.
 */
export function readItemCode(text: string): CodeFence | null {
  const end = text.indexOf('\n');
  const fence = end === -1 ? null : FENCE_OPEN.exec(text.slice(0, end));
  return fence === null ? null : codeBlock(fence, text.slice(end + 1));
}

/** An ATX heading on a single line. */
function parseHeading(lines: readonly string[], i: number): ParseStep | null {
  const heading = HEADING.exec(lines[i] ?? '');
  if (heading === null) return null;
  return {
    block: {
      type: 'heading',
      level: (heading[1] ?? '').length as HeadingLevel,
      text: heading[2] ?? '',
    },
    next: i + 1,
  };
}

/** A thematic break on a single line. */
function parseThematicBreak(lines: readonly string[], i: number): ParseStep | null {
  if (!THEMATIC_BREAK.test(lines[i] ?? '')) return null;
  return { block: { type: 'thematicBreak' }, next: i + 1 };
}

/** A blockquote: the run of `>`-marked lines, parsed recursively as its own blocks. */
function parseBlockquote(lines: readonly string[], i: number, depth: number): ParseStep | null {
  if (matchQuote(lines[i] ?? '', depth) === null) return null;
  const inner: string[] = [];
  let j = i;
  for (; j < lines.length; j += 1) {
    const quoted = matchQuote(lines[j] ?? '', depth);
    if (quoted === null) break;
    inner.push(quoted[1] ?? '');
  }
  return { block: { type: 'blockquote', children: parseBlocks(inner, depth + 1) }, next: j };
}

/** The column an item's `text` starts at on its `line`. */
function contentColumn(line: string, text: string): number {
  const before = line.slice(0, line.length - text.length);
  return leadingSpace(before.replace(/[^ \t]/g, ' ')).columns;
}

/**
 * A list item's whole text, from `text` on its own line `i`, and the line index past it: that
 * line alone, or, where it opens a fence, with its code ({@link readItemCode}).
 */
function readItem(
  lines: readonly string[],
  i: number,
  text: string,
): { readonly text: string; readonly next: number } {
  const fence = FENCE_OPEN.exec(text);
  if (fence === null) return { text, next: i + 1 };
  const column = contentColumn(lines[i] ?? '', text);
  const { code, next } = readFence(lines, i, fence, column, column);
  return { text: `${text}\n${code}`, next };
}

/**
 * An ordered or unordered list: the run of item lines sharing the leading marker. An ordered
 * one also ends at an item of another indent, which opens a list with its own first number.
 */
function parseList(lines: readonly string[], i: number): ParseStep | null {
  const line = lines[i] ?? '';
  const unordered = UNORDERED_ITEM.exec(line);
  const ordered = unordered === null ? ORDERED_ITEM.exec(line) : null;
  if (unordered === null && ordered === null) return null;
  const pattern = ordered !== null ? ORDERED_ITEM : UNORDERED_ITEM;
  // An ordered item's content is its second group, behind the start number; an
  // unordered item's content is its first.
  const textGroup = ordered !== null ? 2 : 1;
  const indent = leadingSpace(line).columns;
  const items: string[] = [];
  let j = i;
  while (j < lines.length) {
    const next = lines[j] ?? '';
    const item = pattern.exec(next);
    if (item === null || (ordered !== null && leadingSpace(next).columns !== indent)) break;
    const content = readItem(lines, j, item[textGroup] ?? '');
    items.push(content.text);
    j = content.next;
  }
  const block: MarkdownBlock =
    ordered !== null
      ? { type: 'list', ordered: true, items, start: Number(ordered[1] ?? '1') }
      : { type: 'list', ordered: false, items };
  return { block, next: j };
}

/**
 * A paragraph: this line and the following lines up to a blank line or the start
 * of another block. The total fallback — always succeeds. Soft line breaks are
 * kept as newlines.
 */
function parseParagraph(lines: readonly string[], i: number, depth: number): ParseStep {
  const paragraph: string[] = [lines[i] ?? ''];
  let j = i + 1;
  for (; j < lines.length; j += 1) {
    const next = lines[j] ?? '';
    if (BLANK.test(next) || startsBlock(next, depth)) break;
    paragraph.push(next);
  }
  return { block: { type: 'paragraph', text: paragraph.join('\n') }, next: j };
}

/** The blocks of `lines`, which stand `depth` quotes in. */
function parseBlocks(lines: readonly string[], depth: number): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    if (BLANK.test(lines[i] ?? '')) {
      i += 1;
      continue;
    }
    const step =
      parseFence(lines, i) ??
      parseHeading(lines, i) ??
      parseThematicBreak(lines, i) ??
      parseBlockquote(lines, i, depth) ??
      parseList(lines, i) ??
      parseParagraph(lines, i, depth);
    blocks.push(step.block);
    i = step.next;
  }

  return blocks;
}

/**
 * Folds markdown source into an ordered list of blocks. Pure and total: any
 * string parses, and text that matches no block construct becomes a paragraph
 * rather than being discarded.
 */
export function parseMarkdown(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  return parseBlocks(lines, 0);
}
