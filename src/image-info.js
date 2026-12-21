'use strict';
// Reads the kind and pixel size of a PNG, JPEG or WebP straight from its bytes, without decoding it. Used to vet pictures that arrive from outside (an AI assistant's custom theme
// art) before they are stored: only these three kinds, never an SVG or anything else a browser would run, and never a picture so large in pixels that drawing it would swamp a Pi.
// Returns { type: 'png'|'jpeg'|'webp', width, height, ext } or null when the bytes are not a picture it recognizes. Covered by test/unit/image-info.test.js.
function imageInfo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  // PNG: signature, then the IHDR chunk holds width and height
  if (buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a && buf.toString('ascii', 12, 16) === 'IHDR') {
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    return w && h ? { type: 'png', width: w, height: h, ext: '.png' } : null;
  }
  // JPEG: markers until a start-of-frame
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        const h = buf.readUInt16BE(i + 5), w = buf.readUInt16BE(i + 7);
        return w && h ? { type: 'jpeg', width: w, height: h, ext: '.jpg' } : null;
      }
      i += 2 + len;
    }
    return null;
  }
  // WebP: RIFF....WEBP, then a lossy (VP8), lossless (VP8L) or extended (VP8X) header
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X' && buf.length >= 30) return { type: 'webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3), ext: '.webp' };
    if (kind === 'VP8L' && buf.length >= 25 && buf[20] === 0x2f) { const b = buf.readUInt32LE(21); return { type: 'webp', width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff), ext: '.webp' }; }
    if (kind === 'VP8 ' && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) return { type: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, ext: '.webp' };
  }
  return null;
}
module.exports = { imageInfo };
