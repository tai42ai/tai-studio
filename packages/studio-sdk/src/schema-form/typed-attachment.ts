/**
 * A typed attachment: an image by its URL (`{url}`) or a stored file by its id
 * (`{file}`), read from what a person types, and the words its chip shows.
 */

/** An attachment a person types: an image by its URL, or a stored file by its id. */
export type TypedAttachment = { readonly url: string } | { readonly file: string };

/** What a typed text was read as: an entry to add, or a URL the attachment refuses. */
export type TypedAttachmentReading =
  { readonly ok: true; readonly entry: TypedAttachment } | { readonly ok: false };

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const DATA_SCHEME = /^data:/i;
const WEB_SCHEME = /^https?:\/\//i;

/** The host of a `<scheme>://` URL: its authority less any user info and port. */
function hostOf(url: string): string {
  const afterScheme = url.slice(url.indexOf('://') + 3);
  const authority = afterScheme.split(/[/?#]/, 1)[0] ?? '';
  const hostAndPort = authority.slice(authority.lastIndexOf('@') + 1);
  if (hostAndPort.startsWith('[')) return hostAndPort.slice(1, hostAndPort.indexOf(']'));
  return hostAndPort.split(':', 1)[0] ?? '';
}

/** The media type a `data:` URI declares: the text before its first `,`, less parameters. */
function dataMediaType(uri: string): string {
  const header = uri.slice('data:'.length).split(',', 1)[0] ?? '';
  return header.split(';', 1)[0] ?? '';
}

/**
 * Whether `url` is one an attachment takes by URL: an absolute `http` or `https` URL
 * with a host, or a `data:` URI of an image.
 */
function isImageUrl(url: string): boolean {
  if (WEB_SCHEME.test(url)) return hostOf(url) !== '';
  if (DATA_SCHEME.test(url)) return dataMediaType(url).startsWith('image/');
  return false;
}

/**
 * Read a typed text (already trimmed and not empty): a text that starts with a URL's
 * scheme (`<scheme>://`, or `data:`) is an image's URL, any other a stored file's id.
 */
export function readTypedAttachment(text: string): TypedAttachmentReading {
  if (!URL_SCHEME.test(text) && !DATA_SCHEME.test(text)) {
    return { ok: true, entry: { file: text } };
  }
  return isImageUrl(text) ? { ok: true, entry: { url: text } } : { ok: false };
}

/** Whether a value item is a typed attachment. */
export function isTypedAttachment(item: unknown): item is TypedAttachment {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return false;
  const keys = Object.keys(item);
  if (keys.length !== 1) return false;
  const [key] = keys;
  return (
    (key === 'url' || key === 'file') && typeof (item as Record<string, unknown>)[key] === 'string'
  );
}

/** The words a typed attachment's chip shows: its text, and how the text was read. */
export interface TypedAttachmentWords {
  readonly name: string;
  readonly word: string | undefined;
}

/** An image's `data:` URI is shown as "Inline image", its own text nowhere. */
export function typedAttachmentWords(entry: TypedAttachment): TypedAttachmentWords {
  if ('file' in entry) return { name: entry.file, word: 'Stored file' };
  if (DATA_SCHEME.test(entry.url)) return { name: 'Inline image', word: undefined };
  return { name: entry.url, word: 'Image URL' };
}
