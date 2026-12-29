/** The code of a key the input method took, which Safari sends once the composition has ended. */
const INPUT_METHOD_KEY = 229;

/**
 * Whether a key press belongs to an input method composing text, such as the Enter that accepts a
 * word. A field that acts on a key leaves such a press alone.
 */
export function isInputMethodKey(event: KeyboardEvent): boolean {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- no other member tells this key
  return event.isComposing || event.keyCode === INPUT_METHOD_KEY;
}
