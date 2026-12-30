/**
 * `CodeEditor` — a text field for source code: numbered lines, and keys that indent and
 * dedent the lines the selection touches. Tab moves focus on, as in every field, so the
 * editor never holds a keyboard; the line under it names the keys.
 *
 * Lines never wrap, so each number stands beside its own line; the numbers follow the
 * text's vertical scroll.
 */
import { type CSSProperties, type KeyboardEvent, type ReactNode, useId, useState } from 'react';
import { flushSync } from 'react-dom';

import { Textarea } from './inputs';

export interface CodeEditorProps {
  readonly value: string;
  readonly onChange: (next: string) => void;
  /** Optional language label, shown as a caption; purely informational. */
  readonly language?: string;
  /** The lines shown before the text scrolls. */
  readonly rows?: number;
  readonly disabled?: boolean;
  /** The editor's name where no enclosing `Field` gives it one. */
  readonly 'aria-label'?: string;
}

const KEYS_LINE = 'Tab moves on · Ctrl-] indents (Cmd-] on a Mac)';

const INDENT = '    ';

/** What a dedent takes off a line: one indent, or as much of one as the line has. */
const LEADING_INDENT = /^(?:\t| {1,4})/;

interface Edit {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

/** `text` with each line the selection touches put through `change`, the selection kept on its characters. */
function changeLines({ text, start, end }: Edit, change: (line: string) => string): Edit {
  const from = text.slice(0, start).lastIndexOf('\n') + 1;
  const lineEnd = text.indexOf('\n', end);
  const to = lineEnd === -1 ? text.length : lineEnd;
  const lines = text.slice(from, to).split('\n');
  const changed = lines.map(change);
  const firstShift = (changed[0] ?? '').length - (lines[0] ?? '').length;
  const block = changed.join('\n');
  const lastLineStart = from + block.lastIndexOf('\n') + 1;
  return {
    text: text.slice(0, from) + block + text.slice(to),
    start: Math.max(from, start + firstShift),
    end: Math.max(lastLineStart, end + block.length - (to - from)),
  };
}

/** The line change `event` asks for, or `null` where it is no indent key. */
function indentKey(event: KeyboardEvent): ((line: string) => string) | null {
  // Alt with Ctrl is how some layouts type a bracket.
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return null;
  if (event.key === ']') return (line) => INDENT + line;
  if (event.key === '[') return (line) => line.replace(LEADING_INDENT, '');
  return null;
}

export function CodeEditor({
  value,
  onChange,
  language,
  rows = 12,
  disabled = false,
  'aria-label': ariaLabel,
}: CodeEditorProps): ReactNode {
  const keysId = useId();
  const [scrollTop, setScrollTop] = useState(0);
  const lineCount = value.split('\n').length;
  const numbers = Array.from({ length: lineCount }, (_, index) => String(index + 1)).join('\n');
  const gutterStyle: CSSProperties & Record<'--code-editor-digits', number> = {
    '--code-editor-digits': String(lineCount).length,
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    const change = indentKey(event);
    if (change === null) return;
    event.preventDefault();
    const area = event.currentTarget;
    const next = changeLines(
      { text: value, start: area.selectionStart, end: area.selectionEnd },
      change,
    );
    // The new text has to be in the field before the selection is set over it.
    flushSync(() => {
      onChange(next.text);
    });
    area.setSelectionRange(next.start, next.end);
  };

  return (
    <div className="tai-stack tai-stack-2">
      {language !== undefined ? <span className="tai-label">{language}</span> : null}
      <div className="tai-code-editor">
        <div className="tai-code-editor-gutter" style={gutterStyle} aria-hidden="true">
          <span
            className="tai-code-editor-numbers"
            style={{ transform: `translateY(${String(-scrollTop)}px)` }}
          >
            {numbers}
          </span>
        </div>
        <Textarea
          className="tai-textarea-mono tai-code-editor-text"
          value={value}
          rows={rows}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-describedby={keysId}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onKeyDown={onKeyDown}
          onScroll={(event) => {
            setScrollTop(event.currentTarget.scrollTop);
          }}
        />
      </div>
      <p id={keysId} className="tai-field-hint" style={{ margin: 0 }}>
        {KEYS_LINE}
      </p>
    </div>
  );
}
