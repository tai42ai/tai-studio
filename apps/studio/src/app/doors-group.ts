/**
 * The Doors group's pages after the Doors page, by the one nav rule: every page token a
 * door's `studio_page` names that no section lists, once, in the registry's order. A token
 * the Studio has a page for is a link; one it has none for is shown as the token itself.
 */
import type { DoorDeclaration } from '@tai42/api-client';
import { isPageToken, type PageToken } from '@tai42/studio-sdk';

/** One page of the group: a page the Studio holds, or a token it holds no page for. */
export type DoorsGroupPage =
  | { readonly kind: 'page'; readonly token: PageToken }
  | { readonly kind: 'no-page'; readonly token: string };

export function doorsGroupPages(
  doors: readonly DoorDeclaration[],
  listed: ReadonlySet<string>,
): DoorsGroupPage[] {
  const seen = new Set<string>();
  const pages: DoorsGroupPage[] = [];
  for (const { studio_page: token } of doors) {
    if (token === null || listed.has(token) || seen.has(token)) continue;
    seen.add(token);
    pages.push(isPageToken(token) ? { kind: 'page', token } : { kind: 'no-page', token });
  }
  return pages;
}
