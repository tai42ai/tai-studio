/**
 * Listing display helpers: the title a listing shows (its `display_name`, or its
 * `name` titleized when the display name is null) and the plain date a listing's
 * last update reads as.
 */

/** The title to show for a listing: its display name, or its name titleized. */
export function listingTitle(displayName: string | null, name: string): string {
  if (displayName !== null && displayName.trim() !== '') return displayName;
  const words = name
    .split(/[\s\-_]+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 0)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return words.length > 0 ? words.join(' ') : name;
}

/**
 * An ISO-8601 `updated_at` rendered as a plain date for a listing's recency.
 * An unparseable value is shown verbatim rather than swallowed.
 */
export function formatUpdatedAt(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString();
}
