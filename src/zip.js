/* Portable ZIP32 store writer (no compression, no external libraries). */
(function (root) {
  "use strict";
  const E = new TextEncoder(),
    table = Uint32Array.from({ length: 256 }, (_, i) => {
      for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
      return i >>> 0;
    });
  function crc(bytes) {
    let c = 0xffffffff;
    for (const v of bytes) c = (c >>> 8) ^ table[(c ^ v) & 255];
    return (c ^ 0xffffffff) >>> 0;
  }
  function buf(n) {
    let a = new Uint8Array(n),
      p = 0,
      d = new DataView(a.buffer);
    return {
      u16(v) {
        d.setUint16(p, v, true);
        p += 2;
      },
      u32(v) {
        d.setUint32(p, v, true);
        p += 4;
      },
      end: a,
    };
  }
  async function pack(entries) {
    if (!entries.length || entries.length > 1000)
      throw Error("Invalid archive entry count.");
    let pos = 0,
      cs = 0,
      local = [],
      dir = [],
      seen = new Set();
    for (const [path, blob] of entries) {
      if (
        typeof path !== "string" ||
        !path ||
        path.length > 220 ||
        path.split("/").some((s) => !s || s === "." || s === "..") ||
        /[\\:\x00-\x1f]/.test(path) ||
        seen.has(path)
      )
        throw Error("Invalid or conflicting archive path.");
      seen.add(path);
      const n = E.encode(path),
        a =
          blob instanceof Uint8Array
            ? blob
            : new Uint8Array(await blob.arrayBuffer()),
        c = crc(a);
      if (pos + a.length > 70 * 1024 * 1024)
        throw Error("Archive is too large. Try fewer sources.");
      const lh = buf(30);
      lh.u32(0x04034b50);
      lh.u16(20);
      lh.u16(2048);
      lh.u16(0);
      lh.u16(0);
      lh.u16(33);
      lh.u32(c);
      lh.u32(a.length);
      lh.u32(a.length);
      lh.u16(n.length);
      lh.u16(0);
      const ch = buf(46);
      ch.u32(0x02014b50);
      ch.u16(20);
      ch.u16(20);
      ch.u16(2048);
      ch.u16(0);
      ch.u16(0);
      ch.u16(33);
      ch.u32(c);
      ch.u32(a.length);
      ch.u32(a.length);
      ch.u16(n.length);
      ch.u16(0);
      ch.u16(0);
      ch.u16(0);
      ch.u16(0);
      ch.u32(0);
      ch.u32(pos);
      cs += 46 + n.length;
      dir.push(ch.end, n);
      local.push(lh.end, n, a);
      pos += 30 + n.length + a.length;
    }
    const e = buf(22);
    e.u32(0x06054b50);
    e.u16(0);
    e.u16(0);
    e.u16(entries.length);
    e.u16(entries.length);
    e.u32(cs);
    e.u32(pos);
    e.u16(0);
    return new Blob([...local, ...dir, e.end], { type: "application/zip" });
  }
  const api = { crc, pack };
  if (typeof module !== "undefined") module.exports = api;
  root.CropZip = api;
})(globalThis);
