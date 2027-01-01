/** How a file format reads on the screen: its label, its order and the groups a box lists it in. */
import type { MediaFormat } from '@tai42/api-client';
import type { SelectGroup } from '@tai42/studio-sdk';

const TEXT = 'text/plain';

/** The groups in the order a box lists them. */
const GROUPS = [
  { kind: 'document', label: 'Documents' },
  { kind: 'image', label: 'Images' },
  { kind: 'audio', label: 'Audio' },
  { kind: 'video', label: 'Video' },
] as const;

/** The label of `format`; one that `formats` does not list is shown as its media type. */
export function formatLabel(formats: readonly MediaFormat[], format: string): string {
  return formats.find((each) => each.format === format)?.label ?? format;
}

/** Orders two formats by the labels they read as. */
export function compareFormats(formats: readonly MediaFormat[], a: string, b: string): number {
  return formatLabel(formats, a).localeCompare(formatLabel(formats, b));
}

/** The kind of `format`; one that `formats` does not list is of the kind its media type names. */
function formatKind(formats: readonly MediaFormat[], format: string): MediaFormat['kind'] {
  return (
    formats.find((each) => each.format === format)?.kind ??
    GROUPS.find(({ kind }) => format.startsWith(`${kind}/`))?.kind ??
    'document'
  );
}

/**
 * The groups of a From or a To box over the `offered` formats, each group by label and Text
 * the first of a To box; a group with no format is left out. The formats in `disabled` are
 * listed and cannot be chosen.
 */
export function formatGroups(
  formats: readonly MediaFormat[],
  offered: readonly string[],
  box: 'from' | 'to',
  disabled: readonly string[] = [],
): SelectGroup[] {
  const textFirst = (format: string): number => (box === 'to' && format === TEXT ? 0 : 1);
  const sorted = [...new Set(offered)].sort(
    (a, b) => textFirst(a) - textFirst(b) || compareFormats(formats, a, b),
  );
  return GROUPS.map(({ kind, label }) => ({
    label,
    options: sorted
      .filter((format) => formatKind(formats, format) === kind)
      .map((format) => ({
        value: format,
        label: formatLabel(formats, format),
        disabled: disabled.includes(format),
      })),
  })).filter(({ options }) => options.length > 0);
}
