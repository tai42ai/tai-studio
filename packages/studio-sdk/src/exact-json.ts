/**
 * Which numbers of a JSON text survive being read. A number is held as a double and written back
 * as the shortest decimal of it, so one with more digits than that holds, or past its range,
 * comes back as another number.
 */

/** A string or a number of a valid JSON text; a string is matched so that nothing in it is. */
const STRING_OR_NUMBER = /"[^"\\]*(?:\\.[^"\\]*)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

/** The significant digits of a decimal and the power of ten of the last one; zero has none. */
function decimalOf(number: string): { readonly digits: string; readonly exponent: number } {
  const [mantissa = '', power = '0'] = number.replace('-', '').toLowerCase().split('e');
  const [whole = '', fraction = ''] = mantissa.split('.');
  const all = whole + fraction;
  let first = 0;
  while (all[first] === '0') first += 1;
  let end = all.length;
  while (end > first && all[end - 1] === '0') end -= 1;
  if (end === first) return { digits: '', exponent: 0 };
  return {
    digits: all.slice(first, end),
    exponent: Number(power) - fraction.length + (all.length - end),
  };
}

/** Whether a JSON number is written back as the number it states. */
function survivesReading(number: string): boolean {
  const read = Number(number);
  if (!Number.isFinite(read)) return false;
  const stated = decimalOf(number);
  const held = decimalOf(String(read));
  return stated.digits === held.digits && stated.exponent === held.exponent;
}

const isLostNumber = (token: string): boolean => !token.startsWith('"') && !survivesReading(token);

/** The numbers of a valid JSON text that reading it would change, as they are written. */
export function inexactNumbers(json: string): string[] {
  return (json.match(STRING_OR_NUMBER) ?? []).filter(isLostNumber);
}

/**
 * Why a valid JSON text is refused where its numbers must hold: the first one that reading it
 * would change, named; `undefined` where every number holds.
 */
export function inexactNumberError(json: string): string | undefined {
  const [first] = inexactNumbers(json);
  return first === undefined ? undefined : inexactNumberSentence(first);
}

/** The sentence refusing a text for its `number`, one that reading it would change. */
export function inexactNumberSentence(number: string): string {
  return `The number ${number} cannot be kept exactly, so another one would be sent.`;
}

/**
 * Reads a JSON text as `JSON.parse` does, but for each number that reading would change, which
 * becomes the text of its digits. Throws what `JSON.parse` throws on a text that is not JSON.
 */
export function parseExactJson(json: string): unknown {
  const read: unknown = JSON.parse(json);
  if (inexactNumbers(json).length === 0) return read;
  return JSON.parse(
    json.replace(STRING_OR_NUMBER, (token) => (isLostNumber(token) ? `"${token}"` : token)),
  );
}
