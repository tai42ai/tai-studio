/** The lines of a place while they are edited: what each box offers and what a choice changes. */
import type { ConversionLine } from '@tai42/api-client';

export type LineSide = 'from' | 'to';

/** One row of the dialog; a box with no choice yet holds the empty string. */
export interface DraftLine {
  readonly id: number;
  readonly from: string;
  readonly to: string;
  /** A Save found the row half filled, and it has not been filled since. */
  readonly told: boolean;
}

export function draftLines(conversions: readonly ConversionLine[]): DraftLine[] {
  return conversions.map(({ from_format: from, to_format: to }, id) => ({
    id,
    from,
    to,
    told: false,
  }));
}

/** An empty row for the end of `lines`. */
export function newLine(lines: readonly DraftLine[]): DraftLine {
  return { id: Math.max(-1, ...lines.map(({ id }) => id)) + 1, from: '', to: '', told: false };
}

/** The box a half filled row still needs, or `undefined` where it has both formats. */
export function emptySide({ from, to }: DraftLine): LineSide | undefined {
  if (from === '') return 'from';
  return to === '' ? 'to' : undefined;
}

/** The formats the offered pairs of `from` lead to. */
function reachedFrom(offered: readonly ConversionLine[], from: string): string[] {
  return offered.filter((pair) => pair.from_format === from).map((pair) => pair.to_format);
}

/** The line with `from` chosen: its To is filled where the format leads to one alone. */
export function withFrom(
  line: DraftLine,
  from: string,
  offered: readonly ConversionLine[],
): DraftLine {
  const [first, ...others] = reachedFrom(offered, from);
  const to = first !== undefined && others.length === 0 ? first : '';
  return { ...line, from, to, told: line.told && to === '' };
}

export function withTo(line: DraftLine, to: string): DraftLine {
  return { ...line, to, told: false };
}

/** The formats of a line's From box: the ones an offered pair starts from, and its own. */
export function fromChoices(offered: readonly ConversionLine[], { from }: DraftLine): string[] {
  const formats = offered.map((pair) => pair.from_format);
  return from === '' ? formats : [...formats, from];
}

/** The formats of a line's To box: the ones its From leads to, and its own. */
export function toChoices(offered: readonly ConversionLine[], { from, to }: DraftLine): string[] {
  const formats = reachedFrom(offered, from);
  return to === '' ? formats : [...formats, to];
}

/** The from-formats the lines other than `line` hold. */
export function heldByOthers(lines: readonly DraftLine[], line: DraftLine): string[] {
  return lines.filter(({ id }) => id !== line.id).map(({ from }) => from);
}
