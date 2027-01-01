/**
 * The caption a media item shows, `undefined` where it has none. A blank one counts as none: it
 * would render an empty `alt` (a decorative-image signal, wrong for a content image) or a blank
 * link label.
 */
export function mediaCaption(caption: string | null | undefined): string | undefined {
  return typeof caption === 'string' && caption.trim() !== '' ? caption : undefined;
}
