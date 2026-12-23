/** A wire value as the text of a `CodeBlock`: a string as it came, anything else as its JSON. */
export function jsonText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}
