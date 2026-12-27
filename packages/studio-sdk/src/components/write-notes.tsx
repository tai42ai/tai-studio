/**
 * `WriteNotes` — the lines a write's answer carries about what it did, each shown as it came,
 * one per line.
 */
import type { ReactNode } from 'react';

export interface WriteNotesProps {
  /** The lines, in the answer's order. */
  readonly lines: readonly string[];
  /** The name of the write that carried them. */
  readonly scope: string;
}

export function WriteNotes({ lines, scope }: WriteNotesProps): ReactNode {
  return (
    <div role="status" aria-label={`${scope} notes`}>
      <ul className="tai-stack tai-stack-2" style={{ margin: 0 }}>
        {lines.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
