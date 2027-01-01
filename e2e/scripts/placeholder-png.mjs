import { crc32, deflateSync } from 'node:zlib';

/**
 * A stubbed served image: a small two-tone PNG (RGB, no filter) built from arithmetic
 * only, so an inline image loads to the same visible picture on every run rather than a
 * black block or a broken-load notice.
 *
 * @param {number} width
 * @param {number} height
 * @returns {Buffer}
 */
export function placeholderPng(width, height) {
  /**
   * @param {string} type
   * @param {Buffer} data
   */
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: RGB
  // Each row is a filter byte (0: none, as `Buffer.alloc` zero-fills) then its pixels.
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x += 1) {
      const light = Math.floor(((x + y) / (width + height)) * 4) % 2 === 0;
      raw.set(light ? [203, 213, 225] : [148, 163, 184], row + 1 + x * 3);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
