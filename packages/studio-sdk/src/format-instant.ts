/**
 * An ISO-8601 instant rendered for humans in the viewer's locale. An unparseable value is
 * shown verbatim rather than swallowed into a placeholder that hides bad data.
 */
export function formatInstant(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}
