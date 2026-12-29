/* Bound source dimensions before assigning the compressed file to an image decoder. */
(function (root) {
  function dimensions(a, type) {
    const d = new DataView(a.buffer, a.byteOffset, a.byteLength);
    const ascii = (s, n) => String.fromCharCode(...a.slice(s, s + n));
    const u24 = (s) => a[s] | (a[s + 1] << 8) | (a[s + 2] << 16);
    let w, h;
    if (type === "image/png" && a.length >= 24 && ascii(12, 4) === "IHDR") {
      w = d.getUint32(16);
      h = d.getUint32(20);
    }
    if (type === "image/jpeg" && a[0] === 255 && a[1] === 216) {
      const frames = [
        192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207,
      ];
      let i = 2;
      while (i + 3 < a.length) {
        if (a[i++] !== 255) break;
        while (a[i] === 255) i++;
        let marker = a[i++];
        if (marker === 217 || marker === 218) break;
        if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
        if (i + 2 > a.length) break;
        const size = d.getUint16(i);
        if (size < 2 || i + size > a.length) break;
        if (frames.includes(marker) && size >= 8) {
          h = d.getUint16(i + 3);
          w = d.getUint16(i + 5);
          break;
        }
        i += size;
      }
    }
    if (
      type === "image/webp" &&
      a.length >= 25 &&
      ascii(0, 4) === "RIFF" &&
      ascii(8, 4) === "WEBP"
    ) {
      let kind = ascii(12, 4);
      if (kind === "VP8X" && a.length >= 30) {
        if (a[20] & 2)
          throw Error("Animated WebP is not supported. Use a still image.");
        w = u24(24) + 1;
        h = u24(27) + 1;
      } else if (kind === "VP8L" && a[20] === 0x2f) {
        let bits = d.getUint32(21, true);
        w = (bits & 16383) + 1;
        h = ((bits >>> 14) & 16383) + 1;
      } else if (
        kind === "VP8 " &&
        a.length >= 30 &&
        a[23] === 157 &&
        a[24] === 1 &&
        a[25] === 42
      ) {
        w = d.getUint16(26, true) & 16383;
        h = d.getUint16(28, true) & 16383;
      }
    }
    if (!w || !h)
      throw Error("Missing image dimensions or unsupported image header.");
    return [w, h];
  }
  // Read only chunk headers, even when an animation marker follows a large
  // ancillary chunk. No compressed pixel payload needs to be copied/decoded.
  async function requireStill(blob, type) {
    if (type === "image/png") {
      let pos = 8,
        count = 0;
      while (pos + 12 <= blob.size && ++count <= 10000) {
        const a = new Uint8Array(await blob.slice(pos, pos + 8).arrayBuffer()),
          d = new DataView(a.buffer);
        const n = d.getUint32(0),
          kind = String.fromCharCode(...a.slice(4));
        if (["acTL", "fcTL", "fdAT"].includes(kind))
          throw Error("Animated PNG is not supported. Use a still image.");
        if (n > blob.size - pos - 12) throw Error("Incomplete PNG chunk.");
        if (kind === "IEND") {
          if (n !== 0) throw Error("Invalid PNG ending.");
          return;
        }
        pos += 12 + n;
      }
      throw Error("Incomplete PNG or too many metadata chunks.");
    }
    if (type === "image/webp") {
      let pos = 12,
        count = 0;
      while (pos + 8 <= blob.size && ++count <= 10000) {
        const a = new Uint8Array(await blob.slice(pos, pos + 8).arrayBuffer()),
          d = new DataView(a.buffer);
        const n = d.getUint32(4, true),
          kind = String.fromCharCode(...a.slice(0, 4));
        if (kind === "ANIM" || kind === "ANMF")
          throw Error("Animated WebP is not supported. Use a still image.");
        if (n + (n % 2) > blob.size - pos - 8)
          throw Error("Incomplete WebP chunk.");
        pos += 8 + n + (n % 2);
      }
      if (pos !== blob.size)
        throw Error("Incomplete WebP or too many metadata chunks.");
    }
  }
  const api = { dimensions, requireStill };
  if (typeof module !== "undefined") module.exports = api;
  root.CropHeaders = api;
})(globalThis);
