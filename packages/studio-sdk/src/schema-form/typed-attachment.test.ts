import { describe, expect, it } from 'vitest';

import { isTypedAttachment, readTypedAttachment, typedAttachmentWords } from './typed-attachment';

describe('readTypedAttachment', () => {
  it('reads a text with no URL scheme as a stored file id', () => {
    expect(readTypedAttachment('res-42')).toEqual({ ok: true, entry: { file: 'res-42' } });
    expect(readTypedAttachment('mailto:alice')).toEqual({
      ok: true,
      entry: { file: 'mailto:alice' },
    });
  });

  it('takes an http or https link with a host as given', () => {
    for (const url of [
      'https://example.com/image.png',
      'http://example.com/a.png',
      'HTTPS://alice@example.com:8443/a.png?x=1',
      'https://[::1]/a.png',
    ]) {
      expect(readTypedAttachment(url)).toEqual({ ok: true, entry: { url } });
    }
  });

  it("takes an image's data: URI", () => {
    const url = 'data:image/png;base64,iVBORw0KGgo=';
    expect(readTypedAttachment(url)).toEqual({ ok: true, entry: { url } });
  });

  it('refuses another scheme, a link with no host and a data: URI of no image', () => {
    for (const text of [
      'ftp://example.com/a.png',
      'https://',
      'http:///a.png',
      'https://alice@:80/a.png',
      'data:text/plain;base64,aGk=',
      'data:,hello',
    ]) {
      expect(readTypedAttachment(text)).toEqual({ ok: false });
    }
  });
});

describe('typedAttachmentWords', () => {
  it('names a link "Image URL" and a stored file "Stored file"', () => {
    expect(typedAttachmentWords({ url: 'https://example.com/a.png' })).toEqual({
      name: 'https://example.com/a.png',
      word: 'Image URL',
    });
    expect(typedAttachmentWords({ file: 'res-42' })).toEqual({
      name: 'res-42',
      word: 'Stored file',
    });
  });

  it('shows a data: URI as "Inline image" alone', () => {
    expect(typedAttachmentWords({ url: 'data:image/png;base64,AAAA' })).toEqual({
      name: 'Inline image',
      word: undefined,
    });
  });
});

describe('isTypedAttachment', () => {
  it('knows `{url}` and `{file}` holding a string, and nothing else', () => {
    expect(isTypedAttachment({ url: 'https://example.com/a.png' })).toBe(true);
    expect(isTypedAttachment({ file: 'res-42' })).toBe(true);
    expect(isTypedAttachment('m-1')).toBe(false);
    expect(isTypedAttachment({ file: 7 })).toBe(false);
    expect(isTypedAttachment({ file: 'a', url: 'b' })).toBe(false);
    expect(isTypedAttachment(null)).toBe(false);
  });
});
