/**
 * The line of a dialog that opens dialogs of its own: a refusal that ends after its inner
 * dialog is gone stands in this one. It is told to the host too, whose own seat holds it back
 * while this dialog is open.
 */
import { useWriteLine, type WriteLineEnds } from '@tai42/studio-sdk';

export function useNestedWriteLine(
  onFailed: WriteLineEnds['failed'],
): ReturnType<typeof useWriteLine> {
  const { ends, ...standing } = useWriteLine(null);
  return {
    ends: {
      ...ends,
      failed: (refusal) => {
        ends.failed(refusal);
        onFailed(refusal);
      },
    },
    ...standing,
  };
}
