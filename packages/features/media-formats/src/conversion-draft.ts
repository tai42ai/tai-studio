/** What the dialog that adds a conversion holds, and the declaration it sends. */
import type { ConversionLine, MediaConversionDeclare } from '@tai42/api-client';

import type { FileInput } from './useFileInput';

export interface ConversionDraft {
  readonly tool: string | null;
  readonly from: string | null;
  readonly to: string | null;
  /** The argument picked or typed; blank for none. */
  readonly fileArgument: string;
  readonly makeDefault: boolean;
}

export const NEW_CONVERSION: ConversionDraft = {
  tool: null,
  from: null,
  to: null,
  fileArgument: '',
  makeDefault: false,
};

/** The draft with another tool: the argument was the last one's, and so was the tick. */
export function withTool(draft: ConversionDraft, tool: string): ConversionDraft {
  return { ...draft, tool, fileArgument: '', makeDefault: false };
}

/** The draft from another format; a file is not converted to the format it has. */
export function withFrom(draft: ConversionDraft, from: string): ConversionDraft {
  return { ...draft, from, to: draft.to === from ? null : draft.to, makeDefault: false };
}

export function withTo(draft: ConversionDraft, to: string): ConversionDraft {
  return { ...draft, to, makeDefault: false };
}

/** The pair chosen, once both formats are. */
export function pairOf({ from, to }: ConversionDraft): ConversionLine | null {
  return from === null || to === null ? null : { from_format: from, to_format: to };
}

/** The argument to name, `null` for none, or `undefined` while it is not known or not picked. */
function fileArgumentOf(draft: ConversionDraft, input: FileInput): string | null | undefined {
  if (input.kind === 'typed') return draft.fileArgument.trim() || null;
  if (input.kind !== 'read') return undefined;
  if (input.names.length <= 1) return null;
  return draft.fileArgument === '' ? undefined : draft.fileArgument;
}

/** The declaration of a complete draft, else `null`. */
export function declarationOf(
  draft: ConversionDraft,
  input: FileInput,
): MediaConversionDeclare | null {
  const pair = pairOf(draft);
  const fileArgument = fileArgumentOf(draft, input);
  if (draft.tool === null || pair === null || fileArgument === undefined) return null;
  return {
    ...pair,
    tool: draft.tool,
    file_argument: fileArgument,
    make_default: draft.makeDefault,
  };
}
