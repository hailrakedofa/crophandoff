const assert = require("node:assert/strict"),
  test = require("node:test"),
  H = require("../src/headers.js"),
  M = require("../src/model.js"),
  R = require("../src/review.js");
test("source header bounds before decoding: JPEG SOF, PNG IHDR, WebP extended/lossless/lossy", () => {
  let p = Buffer.alloc(24);
  p.write("IHDR", 12);
  p.writeUInt32BE(36000, 16);
  p.writeUInt32BE(2000, 20);
  assert.deepEqual(H.dimensions(p, "image/png"), [36000, 2000]);
  let j = Buffer.from([
    255, 216, 255, 224, 0, 4, 0, 0, 255, 194, 0, 8, 8, 0, 99, 1, 200, 1,
  ]);
  assert.deepEqual(H.dimensions(j, "image/jpeg"), [456, 99]);
  let x = Buffer.alloc(30);
  x.write("RIFF", 0);
  x.write("WEBP", 8);
  x.write("VP8X", 12);
  x[24] = 255;
  x[27] = 127;
  assert.deepEqual(H.dimensions(x, "image/webp"), [256, 128]);
  x[20] = 2;
  assert.throws(() => H.dimensions(x, "image/webp"), /Animated/);
  x = Buffer.alloc(30);
  x.write("RIFF");
  x.write("WEBP", 8);
  x.write("VP8L", 12);
  x[20] = 47;
  x.writeUInt32LE((127 << 14) + 255, 21);
  assert.deepEqual(H.dimensions(x, "image/webp"), [256, 128]);
  x.write("VP8 ", 12);
  x[23] = 157;
  x[24] = 1;
  x[25] = 42;
  x.writeUInt16LE(467, 26);
  x.writeUInt16LE(98, 28);
  assert.deepEqual(H.dimensions(x, "image/webp"), [467, 98]);
  for (const typ of ["image/png", "image/jpeg", "image/webp"])
    assert.throws(() => H.dimensions(Buffer.from([0]), typ));
});
test("review bound to effective crop, settings and delivery copy", () => {
  let k = structuredClone(M.presets[0]),
    p = {
      point: [0.45, 0.33],
      overrides: {},
      alt: "",
      credit: "",
      im: { naturalWidth: 300, naturalHeight: 500 },
    };
  p.proofRevision = R.revision(p, k);
  assert.equal(R.approved(p, k), true);
  p.alt = "Bottle";
  assert.equal(R.approved(p, k), false);
  p.alt = "";
  p.overrides[k.targets[0].id] = [0.45, 0.33];
  assert.equal(R.approved(p, k), true);
  k.targets[0].quality--;
  assert.equal(R.approved(p, k), false);
  assert.ok(R.findings(p, k).some((v) => v.g.upscale));
});

test("animated PNG after a large ancillary chunk and animated WebP chunk markers are rejected", async () => {
  const chunk = (kind, data) => {
    const h = Buffer.alloc(8);
    h.writeUInt32BE(data.length);
    h.write(kind, 4);
    return Buffer.concat([h, data, Buffer.alloc(4)]);
  };
  const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const huge = chunk("zTXt", Buffer.alloc(1100000));
  const valid = new Blob([
    header,
    chunk("IHDR", Buffer.alloc(13)),
    huge,
    chunk("IEND", Buffer.alloc(0)),
  ]);
  await H.requireStill(valid, "image/png");
  const apng = new Blob([
    header,
    chunk("IHDR", Buffer.alloc(13)),
    huge,
    chunk("acTL", Buffer.alloc(8)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  await assert.rejects(H.requireStill(apng, "image/png"), /Animated PNG/);
  await assert.rejects(
    H.requireStill(new Blob([header, huge.subarray(0, 100)]), "image/png"),
    /Incomplete/,
  );
  const animated = Buffer.alloc(28);
  animated.write("RIFF", 0);
  animated.writeUInt32LE(20, 4);
  animated.write("WEBP", 8);
  animated.write("ANIM", 12);
  animated.writeUInt32LE(6, 16);
  await assert.rejects(
    H.requireStill(new Blob([animated]), "image/webp"),
    /Animated WebP/,
  );
});
