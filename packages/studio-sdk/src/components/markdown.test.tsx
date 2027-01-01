import { render, screen } from '@testing-library/react';
import { isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CodeBlock } from './code-block';
import { type HeadingLevel, Markdown, type MarkdownBlock, parseMarkdown } from './markdown';
import { MAX_QUOTE_DEPTH } from './markdown-blocks';
import { renderInline } from './markdown-inline';
import { safeHttpUrl } from './primitives';

describe('parseMarkdown — pure block grammar', () => {
  it('reads ATX headings at their level and strips closing hashes', () => {
    expect(parseMarkdown('# Title')).toEqual([{ type: 'heading', level: 1, text: 'Title' }]);
    expect(parseMarkdown('### Deep ###')).toEqual([{ type: 'heading', level: 3, text: 'Deep' }]);
  });

  it('does not treat a hash without a following space as a heading', () => {
    expect(parseMarkdown('#notaheading')).toEqual([{ type: 'paragraph', text: '#notaheading' }]);
  });

  it('captures a fenced code block with its info string as the language', () => {
    expect(parseMarkdown('```ts\nconst x = 1;\n```')).toEqual([
      { type: 'code', language: 'ts', code: 'const x = 1;' },
    ]);
  });

  it('leaves the language undefined on a bare fence', () => {
    expect(parseMarkdown('```\nplain\n```')).toEqual([
      { type: 'code', language: undefined, code: 'plain' },
    ]);
  });

  it('runs an unclosed fence to the end of the document rather than dropping it', () => {
    expect(parseMarkdown('```\nnever closed')).toEqual([
      { type: 'code', language: undefined, code: 'never closed' },
    ]);
  });

  it('groups consecutive unordered items into one list', () => {
    expect(parseMarkdown('- a\n- b\n* c')).toEqual([
      { type: 'list', ordered: false, items: ['a', 'b', 'c'] },
    ]);
  });

  it('groups consecutive ordered items into one ordered list', () => {
    expect(parseMarkdown('1. first\n2. second')).toEqual([
      { type: 'list', ordered: true, items: ['first', 'second'], start: 1 },
    ]);
  });

  it('carries the first item number of an ordered list that does not start at 1', () => {
    expect(parseMarkdown('3. first\n4. second')).toEqual([
      { type: 'list', ordered: true, items: ['first', 'second'], start: 3 },
    ]);
  });

  it('keeps a trailing hash that is not space-separated from the heading content', () => {
    expect(parseMarkdown('# C#')).toEqual([{ type: 'heading', level: 1, text: 'C#' }]);
  });

  it('parses a thematic break independent of the marker character', () => {
    expect(parseMarkdown('---')).toEqual([{ type: 'thematicBreak' }]);
    expect(parseMarkdown('***')).toEqual([{ type: 'thematicBreak' }]);
  });

  it('nests blocks inside a blockquote', () => {
    expect(parseMarkdown('> quoted line')).toEqual([
      { type: 'blockquote', children: [{ type: 'paragraph', text: 'quoted line' }] },
    ]);
  });

  it('joins soft-wrapped lines into a single paragraph and splits on blank lines', () => {
    expect(parseMarkdown('one\ntwo\n\nthree')).toEqual([
      { type: 'paragraph', text: 'one\ntwo' },
      { type: 'paragraph', text: 'three' },
    ]);
  });

  it('lets a heading interrupt an open paragraph', () => {
    expect(parseMarkdown('body\n# Heading')).toEqual([
      { type: 'paragraph', text: 'body' },
      { type: 'heading', level: 1, text: 'Heading' },
    ]);
  });

  it('ends a numbered list at an item of another indent, each list with its own first number', () => {
    expect(parseMarkdown('1. one\n2. two\n   1. sub a\n   2. sub b\n3. three\n4. four')).toEqual([
      { type: 'list', ordered: true, items: ['one', 'two'], start: 1 },
      { type: 'list', ordered: true, items: ['sub a', 'sub b'], start: 1 },
      { type: 'list', ordered: true, items: ['three', 'four'], start: 3 },
    ]);
  });

  it.each([3, 4, 7])('reads a code block %i spaces under a step without that indent', (width) => {
    const pad = ' '.repeat(width);
    const source = `1. step\n${pad}\`\`\`py\n${pad}def f():\n${pad}    return *a*\n\n${pad}\`\`\`\n2. next`;
    expect(parseMarkdown(source)).toEqual([
      { type: 'list', ordered: true, items: ['step'], start: 1 },
      { type: 'code', language: 'py', code: 'def f():\n    return *a*\n' },
      { type: 'list', ordered: true, items: ['next'], start: 2 },
    ]);
  });

  it('takes from a code line only the indent it has, a tab as the columns it spans', () => {
    expect(parseMarkdown('\t```\n\ta\n    b\n  c\n\t\td\n\t```')).toEqual([
      { type: 'code', language: undefined, code: 'a\nb\nc\n\td' },
    ]);
  });

  it('keeps a fence indented four more than the opening one as code', () => {
    expect(parseMarkdown('```md\ntext\n    ```\nmore\n   ```\nafter')).toEqual([
      { type: 'code', language: 'md', code: 'text\n    ```\nmore' },
      { type: 'paragraph', text: 'after' },
    ]);
  });

  it('reads a code block opened on an item’s own line as that item, up to its closing fence', () => {
    const source =
      '1. ```py\n   def f():\n       return 1\n\n   - x\n   ```\n2. next\n\nafter *it*';
    expect(parseMarkdown(source)).toEqual([
      {
        type: 'list',
        ordered: true,
        items: ['```py\ndef f():\n    return 1\n\n- x', 'next'],
        start: 1,
      },
      { type: 'paragraph', text: 'after *it*' },
    ]);
  });

  it('ends a code block an item never closes at the end of the item', () => {
    expect(parseMarkdown('- ```\n  a\n- b\n\nafter')).toEqual([
      { type: 'list', ordered: false, items: ['```\na', 'b'] },
      { type: 'paragraph', text: 'after' },
    ]);
    expect(parseMarkdown('- ~~~sh\n  a\nafter')).toEqual([
      { type: 'list', ordered: false, items: ['~~~sh\na'] },
      { type: 'paragraph', text: 'after' },
    ]);
    expect(parseMarkdown('- ```')).toEqual([{ type: 'list', ordered: false, items: ['```\n'] }]);
  });

  it('takes a tab as the columns it spans when it tells whether a line is still in the item', () => {
    expect(parseMarkdown('- ```\n\tgo()\n\t```\nafter')).toEqual([
      { type: 'list', ordered: false, items: ['```\n\tgo()'] },
      { type: 'paragraph', text: 'after' },
    ]);
  });

  it.each([
    ['spaces', '1. step\n   - ```js\n     go()\n     ```\n   - sub\n2. next'],
    ['tabs', '1. step\n\t-\t```js\n\t\tgo()\n\t\t```\n\t- sub\n2. next'],
  ])('reads a code block on the line of a nested item, indented by %s', (_name, source) => {
    expect(parseMarkdown(source)).toEqual([
      { type: 'list', ordered: true, items: ['step'], start: 1 },
      { type: 'list', ordered: false, items: ['```js\ngo()', 'sub'] },
      { type: 'list', ordered: true, items: ['next'], start: 2 },
    ]);
  });

  it('reads triple backticks at both ends of a line as text, not as the opening of a block', () => {
    expect(parseMarkdown('```npm i``` installs it\n\nthen go on')).toEqual([
      { type: 'paragraph', text: '```npm i``` installs it' },
      { type: 'paragraph', text: 'then go on' },
    ]);
  });

  it('nests quotes to a fixed depth, past which the marks are text', () => {
    let blocks = parseMarkdown('> '.repeat(MAX_QUOTE_DEPTH + 2) + 'deep\n');
    for (let depth = 0; depth < MAX_QUOTE_DEPTH; depth += 1) {
      const [quote] = blocks;
      if (quote?.type !== 'blockquote') throw new Error(`expected a quote at ${String(depth)}`);
      blocks = [...quote.children];
    }
    expect(blocks).toEqual([{ type: 'paragraph', text: '> > deep' }]);
  });

  it('normalizes CRLF line endings', () => {
    expect(parseMarkdown('# Title\r\n\r\nbody')).toEqual([
      { type: 'heading', level: 1, text: 'Title' },
      { type: 'paragraph', text: 'body' },
    ]);
  });
});

describe('Markdown — rendering', () => {
  it('renders headings, paragraphs and lists as semantic elements on the prose ground', () => {
    const { container } = render(
      <Markdown markdown={'# Heading\n\nA paragraph.\n\n- one\n- two'} />,
    );
    expect(container.firstElementChild).toHaveClass('tai-prose');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Heading');
    expect(container.querySelector('p')).toHaveTextContent('A paragraph.');
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['one', 'two']);
  });

  it('renders emphasis and strong emphasis as <em> and <strong>', () => {
    const { container } = render(<Markdown markdown={'*soft* and **hard**'} />);
    expect(container.querySelector('em')).toHaveTextContent('soft');
    expect(container.querySelector('strong')).toHaveTextContent('hard');
  });

  it('renders underscore emphasis and strong emphasis as <em> and <strong>', () => {
    const { container } = render(<Markdown markdown={'_italic_ and __bold__'} />);
    expect(container.querySelector('em')).toHaveTextContent('italic');
    expect(container.querySelector('strong')).toHaveTextContent('bold');
  });

  it('renders a multi-word underscore run', () => {
    const { container } = render(<Markdown markdown={'_bar baz_'} />);
    expect(container.querySelector('em')).toHaveTextContent('bar baz');
  });

  it('renders underscore emphasis flanked by prose', () => {
    const { container } = render(<Markdown markdown={'an _italic_ word'} />);
    expect(container.querySelector('em')).toHaveTextContent('italic');
    expect(container.querySelector('p')?.textContent).toBe('an italic word');
  });

  it('renders underscore emphasis flanked by punctuation', () => {
    const { container } = render(<Markdown markdown={'(_x_)'} />);
    expect(container.querySelector('em')).toHaveTextContent('x');
    expect(container.querySelector('p')?.textContent).toBe('(x)');
  });

  it('renders underscore emphasis nested inside star strong', () => {
    const { container } = render(<Markdown markdown={'**a _b_ c**'} />);
    const strong = container.querySelector('strong');
    expect(strong).not.toBeNull();
    expect(strong?.querySelector('em')).toHaveTextContent('b');
    expect(strong?.textContent).toBe('a b c');
  });

  it('renders a standalone __proto__ as strong per CommonMark flanking', () => {
    const { container } = render(<Markdown markdown={'__proto__'} />);
    expect(container.querySelector('strong')).toHaveTextContent('proto');
  });

  it('leaves intraword underscores and spaced asterisks as literal text', () => {
    const { container } = render(
      <Markdown markdown={'user_id_field, a_b_c, foo__bar__baz, a__proto__b, w * h * d'} />,
    );
    expect(container.querySelector('em')).toBeNull();
    expect(container.querySelector('strong')).toBeNull();
    expect(container.querySelector('p')?.textContent).toBe(
      'user_id_field, a_b_c, foo__bar__baz, a__proto__b, w * h * d',
    );
  });

  it('numbers an ordered list from its first item number with <ol start>', () => {
    const { container } = render(<Markdown markdown={'3. first\n4. second'} />);
    expect(container.querySelector('ol')).toHaveAttribute('start', '3');
  });

  it('omits the start attribute on an ordered list that begins at 1', () => {
    const { container } = render(<Markdown markdown={'1. first\n2. second'} />);
    expect(container.querySelector('ol')).not.toHaveAttribute('start');
  });

  it('renders inline code as an escaped <code> element', () => {
    const { container } = render(<Markdown markdown={'call `render()` now'} />);
    const code = container.querySelector('code');
    expect(code).toHaveTextContent('render()');
  });

  it('renders a one-line snippet in triple backticks as inline code, and the rest as text', () => {
    const { container } = render(<Markdown markdown={'```npm i *x*``` then *go*'} />);
    expect(container.querySelector('pre')).toBeNull();
    expect(container.querySelector('p > code')?.textContent).toBe('npm i *x*');
    expect(container.querySelector('p')?.textContent).toBe('npm i *x* then go');
  });

  it('closes a code span with a run of as many backticks as opened it', () => {
    const { container } = render(<Markdown markdown={'``a`b`` and ``c` d'} />);
    expect(Array.from(container.querySelectorAll('code')).map((c) => c.textContent)).toEqual([
      'a`b',
    ]);
    expect(container.querySelector('p')?.textContent).toBe('a`b and ``c` d');
  });

  it('never pairs a star outside code with one inside a code span', () => {
    const { container } = render(<Markdown markdown={'use *.ts and `*.tsx` files'} />);
    expect(container.querySelector('em')).toBeNull();
    expect(container.querySelector('code')?.textContent).toBe('*.tsx');
    expect(container.querySelector('p')?.textContent).toBe('use *.ts and *.tsx files');
  });

  it('keeps a code span whole inside an emphasis run', () => {
    const { container } = render(<Markdown markdown={'*all `*.ts` files*'} />);
    expect(container.querySelector('em')?.textContent).toBe('all *.ts files');
    expect(container.querySelector('em > code')?.textContent).toBe('*.ts');
  });

  it.each(['имя_поля_один', 'שם_של_שדה', 'नाम_की_सूची', '𞤢_𞤣_𞤤'])(
    'keeps the underscores inside the name %s',
    (name) => {
      const { container } = render(<Markdown markdown={`the ${name} field`} />);
      expect(container.querySelector('em')).toBeNull();
      expect(container.querySelector('p')?.textContent).toBe(`the ${name} field`);
    },
  );

  it('draws a line of thousands of quote marks', () => {
    const { container } = render(<Markdown markdown={'>'.repeat(20_000)} />);
    expect(container.querySelectorAll('blockquote')).toHaveLength(MAX_QUOTE_DEPTH);
    expect(container.textContent).toBe('>'.repeat(20_000 - MAX_QUOTE_DEPTH));
  });

  it('delegates a fenced block to CodeBlock, preserving the code verbatim', () => {
    const { container } = render(<Markdown markdown={'```py\nprint(1)\n```'} />);
    const pre = container.querySelector('pre.tai-code-block');
    expect(pre).not.toBeNull();
    expect(pre).toHaveTextContent('print(1)');
    expect(screen.getByText('py')).toHaveClass('tai-label');
  });

  it('draws a code block opened on an item’s own line inside that item', () => {
    const { container } = render(
      <Markdown markdown={'- ```py\n  a = *b*\n  ```\n- `c` next\n\nafter'} />,
    );
    const [first, second] = container.querySelectorAll('ul > li');
    expect(first?.querySelector('pre > code')?.textContent).toBe('a = *b*');
    expect(first?.querySelector('.tai-label')?.textContent).toBe('py');
    expect(second?.innerHTML).toBe('<code>c</code> next');
    expect(container.querySelectorAll('pre')).toHaveLength(1);
    expect(screen.getByText('after').tagName).toBe('P');
  });

  it('draws an item whose code block has no line yet as an empty code block', () => {
    const { container } = render(<Markdown markdown={'- ```'} />);
    expect(container.querySelector('li pre > code')?.textContent).toBe('');
  });

  it('never opens a code block inside a link’s text', () => {
    const { container } = render(<Markdown markdown={'see [```\nx](https://example.com)'} />);
    expect(container.querySelector('pre')).toBeNull();
    expect(container.querySelector('a')?.textContent).toBe('```\nx');
  });

  it('appends a caller className to the prose class without replacing it', () => {
    const { container } = render(<Markdown markdown="x" className="mt-4" />);
    expect(container.firstElementChild).toHaveClass('tai-prose', 'mt-4');
  });
});

describe('Markdown — link safety', () => {
  it('renders an absolute http(s) link as a blank-target anchor with a hardened rel', () => {
    render(<Markdown markdown="[docs](https://example.com/guide)" />);
    const link = screen.getByRole('link', { name: 'docs' });
    expect(link).toHaveAttribute('href', 'https://example.com/guide');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer external');
  });

  it.each([
    'https://example.com/wiki/Mercury_(planet)',
    'https://example.com/a_(b_(c)_d)_e',
    'https://example.com/(a)(b)?q=(c)',
  ])('takes the address %s whole, for a link and an image', (address) => {
    const { container } = render(
      <Markdown markdown={`see [it](${address}), ![pic](${address})!`} />,
    );
    expect(screen.getByRole('link', { name: 'it' })).toHaveAttribute('href', address);
    expect(container.querySelector('p')?.textContent).toBe('see it, pic!');
  });

  it('ends an address whose parentheses do not balance at its first closing one', () => {
    const { container } = render(<Markdown markdown="[it](https://example.com/(a) b" />);
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://example.com/(a');
    expect(container.querySelector('p')?.textContent).toBe('it b');
  });

  it('neutralizes a javascript: link into plain text with no anchor', () => {
    const { container } = render(<Markdown markdown="[click](javascript:alert(1))" />);
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('click')).toBeInTheDocument();
  });

  it('neutralizes a data: link into plain text with no anchor', () => {
    const { container } = render(
      <Markdown markdown="[x](data:text/html,<script>alert(1)</script>)" />,
    );
    expect(container.querySelector('a')).toBeNull();
  });

  it('neutralizes a relative link into plain text with no anchor', () => {
    const { container } = render(<Markdown markdown="[home](/settings)" />);
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('home')).toBeInTheDocument();
  });

  it('neutralizes a userinfo authority whose label spells a trusted host', () => {
    // `trusted.com@evil.com` parses with host `evil.com` — a link-spoof: the
    // label reads as the trusted host, the navigation lands on the attacker's.
    const { container } = render(
      <Markdown markdown="[trusted.com](https://trusted.com@evil.com)" />,
    );
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('trusted.com')).toBeInTheDocument();
  });

  it('neutralizes a bare `user@` authority with no password', () => {
    const { container } = render(<Markdown markdown="[home](https://alice@evil.com)" />);
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('home')).toBeInTheDocument();
  });
});

describe('Markdown — no HTML sink (XSS pins)', () => {
  it('renders a <script> tag in source as inert escaped text, never an element', () => {
    const { container } = render(<Markdown markdown={'before <script>alert(1)</script> after'} />);
    expect(container.querySelector('script')).toBeNull();
    const paragraph = container.querySelector('p');
    expect(paragraph?.textContent).toContain('<script>alert(1)</script>');
  });

  it('renders an <img onerror=...> in source as inert text, never an image', () => {
    const { container } = render(<Markdown markdown={'<img src=x onerror="alert(1)">'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('p')?.textContent).toContain('onerror');
  });

  it('never emits an <img> for markdown image syntax — only the alt text survives', () => {
    const { container } = render(<Markdown markdown="![diagram](https://example.com/x.png)" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('diagram')).toBeInTheDocument();
  });

  it('renders a script payload inside a fenced block as escaped text, never an element', () => {
    const { container } = render(<Markdown markdown={'```\n<script>alert(1)</script>\n```'} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('pre')).toHaveTextContent('<script>alert(1)</script>');
  });

  it('renders HTML inside inline code as escaped text', () => {
    const { container } = render(<Markdown markdown={'use `<b>bold</b>` here'} />);
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('code')).toHaveTextContent('<b>bold</b>');
  });

  it('keeps an HTML link label inert under an unsafe scheme — no anchor, no element', () => {
    const { container } = render(<Markdown markdown={'[<b>x</b>](vbscript:danger)'} />);
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('p')?.textContent).toContain('<b>x</b>');
  });
});

/** Counts the scanned inline nodes that are React elements of a given tag. */
function countInlineElements(nodes: readonly ReactNode[], tag: string): number {
  return nodes.filter((node) => isValidElement(node) && node.type === tag).length;
}

// These guards watch the inline scanner's growth curve. They run the scanner
// directly (`renderInline`) over a read-counting view of the source, so the only
// thing measured is how many characters the scan visits — a deterministic
// operation count, unaffected by coverage instrumentation or machine speed (as a
// wall-clock bound would be). A near-linear scan visits ~c·n characters and
// quadruples that work when its input quadruples; a superlinear one grows far
// faster, so a 4x input costs far more than 4x the visits.

/** Property keys that are canonical array indices — the character reads to tally. */
const CHAR_INDEX = /^\d+$/;

/**
 * A read-counting view over `source`. It answers `length`, indexed character reads
 * (`view[i]`), `slice`, `indexOf`, and string coercion exactly as the primitive
 * would, and tallies every indexed character read. The inline scanner reaches each
 * character of its input through an indexed read, so the tally is the scanner's
 * character-visit count — the work a tail re-walk would multiply.
 */
function readCountingView(source: string): { readonly text: string; readonly reads: () => number } {
  let count = 0;
  const view = new Proxy(
    {},
    {
      get(_target, key) {
        if (typeof key === 'string' && CHAR_INDEX.test(key)) {
          count += 1;
          return source[Number(key)];
        }
        if (key === 'length') return source.length;
        if (key === 'slice') {
          return (start?: number, end?: number) => source.slice(start, end);
        }
        if (key === 'indexOf') {
          return (search: string, from?: number) => source.indexOf(search, from);
        }
        if (key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf') {
          return () => source;
        }
        return undefined;
      },
    },
  );
  return { text: view as unknown as string, reads: () => count };
}

/** Resolves `source` through the scanner and reports the characters it visited. */
function scanWork(source: string): {
  readonly reads: number;
  readonly nodes: readonly ReactNode[];
} {
  const { text, reads } = readCountingView(source);
  const nodes = renderInline(text, 'k');
  return { reads: reads(), nodes };
}

// Linear growth quadruples the visited characters for a 4x input (measured ~4.0x);
// this ceiling clears that with headroom yet sits far below the ~16x a superlinear
// scan would cost, so it separates the two without racing machine speed.
const NEAR_LINEAR = 6;

describe('Markdown — inline scanner scans in near-linear time', () => {
  // An all-literal wall of emphasis openers with no reachable closer resolves to a
  // single text node, so the scan's whole cost is the character walk. The characters
  // it visits must grow linearly with the wall's length.
  it('scans a wall of unclosed emphasis openers as literal text', () => {
    const small = scanWork(' *a'.repeat(2000));
    const large = scanWork(' *a'.repeat(8000));
    expect(countInlineElements(small.nodes, 'em')).toBe(0);
    expect(countInlineElements(small.nodes, 'strong')).toBe(0);
    expect(large.reads).toBeLessThan(small.reads * NEAR_LINEAR);
  });

  // A wall of link openers with no closer: same shape, exercising the bracket
  // scanner, which bails at the first missing `]`.
  it('scans a wall of unmatched brackets as literal text', () => {
    const smallSource = '['.repeat(2000);
    const small = scanWork(smallSource);
    const large = scanWork('['.repeat(8000));
    expect(countInlineElements(small.nodes, 'a')).toBe(0);
    expect(small.nodes).toEqual([smallSource]);
    expect(large.reads).toBeLessThan(small.reads * NEAR_LINEAR);
  });

  // A wall of link openers each carrying a label and an open destination that never
  // closes: '[a]([a](...'. Every candidate reaches the destination scanner — the one
  // path that can go quadratic — yet the whole input resolves to a single literal
  // node. The destination memo keeps the visited characters linear; a scan that
  // re-walked the destination per candidate would grow quadratically.
  it('scans a wall of unterminated bracket destinations as literal text', () => {
    const smallSource = '[a]('.repeat(2000);
    const small = scanWork(smallSource);
    const large = scanWork('[a]('.repeat(8000));
    expect(countInlineElements(small.nodes, 'a')).toBe(0);
    expect(small.nodes).toEqual([smallSource]);
    expect(large.reads).toBeLessThan(small.reads * NEAR_LINEAR);
  });

  // The same '[a](' wall terminated by a single trailing space rather than
  // end-of-text: every candidate's destination scan runs off to the SAME trailing
  // whitespace, so a memo keyed only on end-of-text would rescan it per candidate.
  // The generalized no-`)` memo covers the whitespace stop, keeping the visits
  // linear.
  it('scans a wall of bracket destinations ending at a trailing space as literal text', () => {
    const smallSource = '[a]('.repeat(2000) + ' ';
    const small = scanWork(smallSource);
    const large = scanWork('[a]('.repeat(8000) + ' ');
    expect(countInlineElements(small.nodes, 'a')).toBe(0);
    expect(small.nodes).toEqual([smallSource]);
    expect(large.reads).toBeLessThan(small.reads * NEAR_LINEAR);
  });

  // The same shape terminated by a trailing newline instead of a space: another
  // whitespace stop the end-of-text-only memo would miss.
  it('scans a wall of bracket destinations ending at a trailing newline as literal text', () => {
    const smallSource = '[a]('.repeat(2000) + '\n';
    const small = scanWork(smallSource);
    const large = scanWork('[a]('.repeat(8000) + '\n');
    expect(countInlineElements(small.nodes, 'a')).toBe(0);
    expect(small.nodes).toEqual([smallSource]);
    expect(large.reads).toBeLessThan(small.reads * NEAR_LINEAR);
  });

  // Destinations whose parentheses never balance, one after another in a single run:
  // each is resolved without walking the rest of the run again.
  it('resolves a wall of destinations with unbalanced parentheses', () => {
    const scan = (count: number): number => {
      const { reads, nodes } = scanWork('[a]((b)'.repeat(count));
      expect(countInlineElements(nodes, 'span')).toBe(count);
      return reads;
    };
    const small = scan(2000);
    const large = scan(8000);
    expect(large).toBeLessThan(small * NEAR_LINEAR);
  });

  // A many-matches input: every `*a*` run is a distinct match, so the scan emits one
  // node per run. The property guarded is that resolving each match does NOT re-walk
  // the remaining tail — a per-match cursor keeps the characters visited linear in
  // the run count, whereas a scan that re-walked the tail per match would visit ~n²
  // characters.
  it('resolves many adjacent emphasis runs without re-walking the tail', () => {
    const scan = (runCount: number): number => {
      const { reads, nodes } = scanWork('*a* '.repeat(runCount));
      expect(countInlineElements(nodes, 'em')).toBe(runCount);
      return reads;
    };
    const small = scan(2000);
    const large = scan(8000);
    expect(large).toBeLessThan(small * NEAR_LINEAR);
  });
});

describe('Markdown — emphasis delimiter edge cases', () => {
  it('reads *** a *** as strong over the leftover marker', () => {
    const { container } = render(<Markdown markdown={'***a***'} />);
    const strong = container.querySelector('strong');
    expect(strong).toHaveTextContent('*a');
    // The unmatched trailing marker stays literal text after the run.
    expect(container.querySelector('p')?.textContent).toBe('*a*');
  });

  it('reads **a* as an emphasis run whose body keeps the extra star', () => {
    const { container } = render(<Markdown markdown={'**a*'} />);
    expect(container.querySelector('strong')).toBeNull();
    expect(container.querySelector('em')).toHaveTextContent('*a');
  });

  it('splits *a**b* into two adjacent emphasis runs', () => {
    const { container } = render(<Markdown markdown={'*a**b*'} />);
    const ems = container.querySelectorAll('em');
    expect(Array.from(ems).map((em) => em.textContent)).toEqual(['a', 'b']);
  });

  it('reads **a****b** as two strong runs', () => {
    const { container } = render(<Markdown markdown={'**a****b**'} />);
    const strongs = container.querySelectorAll('strong');
    expect(Array.from(strongs).map((s) => s.textContent)).toEqual(['a', 'b']);
    expect(container.querySelector('em')).toBeNull();
  });

  it('reads a bare **** line as a thematic break, never emphasis', () => {
    // A line of only stars is a block-level thematic break: it renders as a rule
    // and never reaches the inline scanner.
    const { container } = render(<Markdown markdown={'****'} />);
    expect(container.querySelector('hr')).not.toBeNull();
    expect(container.querySelector('em')).toBeNull();
    expect(container.querySelector('strong')).toBeNull();
  });

  it('reads a bare __ __ line as a thematic break, never emphasis', () => {
    const { container } = render(<Markdown markdown={'__ __'} />);
    expect(container.querySelector('hr')).not.toBeNull();
    expect(container.querySelector('em')).toBeNull();
    expect(container.querySelector('strong')).toBeNull();
  });

  it('reads an inline **** run as an emphasis span around a literal star', () => {
    // The same star run inside prose does reach the inline scanner.
    const { container } = render(<Markdown markdown={'x ****'} />);
    expect(container.querySelector('em')).toHaveTextContent('*');
    expect(container.querySelector('p')?.textContent).toBe('x **');
  });

  it('keeps an inner __ that abuts a word inside one strong run', () => {
    const { container } = render(<Markdown markdown={'__a__b c__'} />);
    const strongs = container.querySelectorAll('strong');
    expect(strongs).toHaveLength(1);
    expect(strongs[0]).toHaveTextContent('a__b c');
  });

  it('keeps an inner _ that abuts a word inside one emphasis run', () => {
    const { container } = render(<Markdown markdown={'_a_b c_'} />);
    const ems = container.querySelectorAll('em');
    expect(ems).toHaveLength(1);
    expect(ems[0]).toHaveTextContent('a_b c');
  });

  it('renders adjacent strong then underscore emphasis', () => {
    const { container } = render(<Markdown markdown={'**a**_b_'} />);
    expect(container.querySelector('strong')).toHaveTextContent('a');
    expect(container.querySelector('em')).toHaveTextContent('b');
  });

  it('reopens an underscore run immediately after a consumed run (cursor lookbehind)', () => {
    const { container } = render(<Markdown markdown={'_a_-_b_'} />);
    const ems = container.querySelectorAll('em');
    expect(Array.from(ems).map((em) => em.textContent)).toEqual(['a', 'b']);
    expect(container.querySelector('p')?.textContent).toBe('a-b');
  });

  it('binds a doubled star as one strong run, not two emphasis runs', () => {
    const { container } = render(<Markdown markdown={'**b**'} />);
    expect(container.querySelector('strong')).toHaveTextContent('b');
    expect(container.querySelector('em')).toBeNull();
  });

  it('does not cross a newline when pairing a run', () => {
    const { container } = render(<Markdown markdown={'**a\nb**'} />);
    expect(container.querySelector('strong')).toBeNull();
    expect(container.querySelector('em')).toBeNull();
  });

  it('pairs each line independently within a soft-wrapped paragraph', () => {
    const { container } = render(<Markdown markdown={'*a*\n*b*'} />);
    const ems = container.querySelectorAll('em');
    expect(Array.from(ems).map((em) => em.textContent)).toEqual(['a', 'b']);
  });

  it('leaves a marker opened over a non-breaking space literal', () => {
    const source = '* a*';
    const { container } = render(<Markdown markdown={source} />);
    expect(container.querySelector('em')).toBeNull();
    expect(container.querySelector('p')?.textContent).toBe(source);
  });

  it('recovers emphasis after an unterminated backtick', () => {
    const { container } = render(<Markdown markdown={'`x *a*'} />);
    expect(container.querySelector('code')).toBeNull();
    expect(container.querySelector('em')).toHaveTextContent('a');
    expect(container.querySelector('p')?.textContent).toBe('`x a');
  });
});

// A reference renderer that pins the inline grammar the linear scanner must equal — a
// regular expression per rule and a slice-based peel loop — so the fuzz below proves the two
// are character-for-character equal. The rules read the text with its code spans blanked out,
// so no marker or bracket inside a span takes part in one of them.
const REF_CODE = /(?<!`)(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/g;
const REF_BRACKETED = {
  image: /!\[([^\]]*)\]\(/g,
  link: /\[([^\]]+)\]\(/g,
} as const;
const REF_RUNS = [
  {
    kind: 'strong',
    pattern:
      /\*\*(?=\S)([^\n]+?)(?<=\S)\*\*|(?<![\p{L}\p{M}\p{N}_])__(?=\S)([^\n]+?)(?<=\S)__(?![\p{L}\p{M}\p{N}_])/u,
  },
  {
    kind: 'emphasis',
    pattern:
      /\*(?=\S)([^\n]+?)(?<=\S)\*|(?<![\p{L}\p{M}\p{N}_])_(?=\S)([^\n]+?)(?<=\S)_(?![\p{L}\p{M}\p{N}_])/u,
  },
] as const;

interface RefMatch {
  readonly kind: 'code' | 'image' | 'link' | 'strong' | 'emphasis';
  readonly index: number;
  readonly length: number;
  readonly content: string;
  readonly address?: string;
}

/**
 * The address starting at `start`: up to the `)` that closes the bracket before it, or, where
 * none does, up to the first `)`; no space stands in it.
 */
function refAddress(text: string, start: number): string | null {
  const run = /^\S*/.exec(text.slice(start))?.[0] ?? '';
  let depth = 0;
  for (let k = 0; k < run.length; k += 1) {
    if (run[k] === '(') depth += 1;
    if (run[k] === ')') depth -= 1;
    if (depth < 0) return k > 0 ? run.slice(0, k) : null;
  }
  const first = run.indexOf(')');
  return first > 0 ? run.slice(0, first) : null;
}

function refBracketed(kind: 'image' | 'link', text: string, blanked: string): RefMatch | null {
  const pattern = REF_BRACKETED[kind];
  pattern.lastIndex = 0;
  for (let match = pattern.exec(blanked); match !== null; match = pattern.exec(blanked)) {
    const start = match.index + match[0].length;
    const address = refAddress(blanked, start);
    if (address !== null) {
      const open = match.index + (kind === 'image' ? 2 : 1);
      return {
        kind,
        index: match.index,
        length: start + address.length + 1 - match.index,
        content: text.slice(open, start - 2),
        address: text.slice(start, start + address.length),
      };
    }
    pattern.lastIndex = match.index + 1;
  }
  return null;
}

function refNextInline(text: string): RefMatch | null {
  const blanked = text.replace(REF_CODE, (span) => '\u0000'.repeat(span.length));
  REF_CODE.lastIndex = 0;
  const code = REF_CODE.exec(text);
  const found: (RefMatch | null)[] = [
    code === null
      ? null
      : { kind: 'code', index: code.index, length: code[0].length, content: code[2] ?? '' },
    refBracketed('image', text, blanked),
    refBracketed('link', text, blanked),
    ...REF_RUNS.map(({ kind, pattern }): RefMatch | null => {
      const match = pattern.exec(blanked);
      if (match === null) return null;
      const { index } = match;
      const mark = kind === 'strong' ? 2 : 1;
      const end = index + match[0].length;
      return { kind, index, length: end - index, content: text.slice(index + mark, end - mark) };
    }),
  ];
  let best: RefMatch | null = null;
  for (const match of found) {
    if (match !== null && (best === null || match.index < best.index)) best = match;
  }
  return best;
}

function refRenderInline(text: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let rest = text;
  let offset = 0;
  while (rest.length > 0) {
    const found = refNextInline(rest);
    if (found === null) {
      nodes.push(rest);
      break;
    }
    if (found.index > 0) nodes.push(rest.slice(0, found.index));
    nodes.push(refRenderMatch(found, `${keyBase}-${String(offset + found.index)}`));
    const consumed = found.index + found.length;
    offset += consumed;
    rest = rest.slice(consumed);
  }
  return nodes;
}

function refRenderMatch(found: RefMatch, key: string): ReactNode {
  const { content } = found;
  switch (found.kind) {
    case 'code':
      return <code key={key}>{content}</code>;
    case 'image':
      return content;
    case 'link': {
      const url = safeHttpUrl(found.address ?? '');
      const children = refRenderInline(content, `${key}-t`);
      if (url === undefined) return <span key={key}>{children}</span>;
      return (
        <a key={key} href={url} target="_blank" rel="noopener noreferrer external">
          {children}
        </a>
      );
    }
    case 'strong':
      return <strong key={key}>{refRenderInline(content, `${key}-t`)}</strong>;
    case 'emphasis':
      return <em key={key}>{refRenderInline(content, `${key}-t`)}</em>;
  }
}

const REF_HEADING_TAG: Record<HeadingLevel, 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'> = {
  1: 'h1',
  2: 'h2',
  3: 'h3',
  4: 'h4',
  5: 'h5',
  6: 'h6',
};

function refRenderBlock(block: MarkdownBlock, key: string): ReactNode {
  switch (block.type) {
    case 'heading': {
      const Tag = REF_HEADING_TAG[block.level];
      return <Tag key={key}>{refRenderInline(block.text, key)}</Tag>;
    }
    case 'paragraph':
      return <p key={key}>{refRenderInline(block.text, key)}</p>;
    case 'code':
      return <CodeBlock key={key} code={block.code} language={block.language} />;
    case 'list': {
      const items = block.items.map((item, index) => {
        const itemKey = `${key}-${String(index)}`;
        return <li key={itemKey}>{refRenderInline(item, itemKey)}</li>;
      });
      if (block.ordered) {
        const start = block.start !== undefined && block.start !== 1 ? block.start : undefined;
        return (
          <ol key={key} start={start}>
            {items}
          </ol>
        );
      }
      return <ul key={key}>{items}</ul>;
    }
    case 'blockquote':
      return (
        <blockquote key={key}>
          {block.children.map((child, index) => refRenderBlock(child, `${key}-${String(index)}`))}
        </blockquote>
      );
    case 'thematicBreak':
      return <hr key={key} />;
  }
}

function ReferenceMarkdown({ markdown }: { readonly markdown: string }): ReactNode {
  const blocks = parseMarkdown(markdown);
  return (
    <div className="tai-prose">
      {blocks.map((block, index) => refRenderBlock(block, `b${String(index)}`))}
    </div>
  );
}

/** A deterministic PRNG (mulberry32) so the fuzz corpus is fixed across runs. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** True when any block (or nested block) is a fenced code block, or a list item holds one. */
function hasCodeBlock(blocks: readonly MarkdownBlock[]): boolean {
  return blocks.some(
    (block) =>
      block.type === 'code' ||
      (block.type === 'list' && block.items.some((item) => item.includes('\n'))) ||
      (block.type === 'blockquote' && hasCodeBlock(block.children)),
  );
}

describe('Markdown — differential fuzz against the reference renderer', () => {
  it('renders identically to the reference over a seeded random corpus', () => {
    const alphabet = ['*', '_', 'a', 'x', '`', '[', ']', '(', ')', '!', '\n', ' ', 'я'];
    const random = mulberry32(0x1a2b3c4d);
    let compared = 0;
    for (let sample = 0; sample < 3000; sample += 1) {
      const length = 1 + Math.floor(random() * 12);
      let source = '';
      for (let ch = 0; ch < length; ch += 1) {
        source += alphabet[Math.floor(random() * alphabet.length)] ?? '';
      }
      // Fenced code carries no inline markup; skip it so the comparison stays on
      // the inline surface the scanner rewrites.
      if (hasCodeBlock(parseMarkdown(source))) continue;
      const actual = renderToStaticMarkup(<Markdown markdown={source} />);
      const reference = renderToStaticMarkup(<ReferenceMarkdown markdown={source} />);
      expect(actual, `mismatch for ${JSON.stringify(source)}`).toBe(reference);
      compared += 1;
    }
    expect(compared).toBeGreaterThan(2000);
  });
});
