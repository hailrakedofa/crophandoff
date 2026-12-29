const test = require("node:test"),
  assert = require("node:assert/strict");
const M = require("../src/model.js"),
  Z = require("../src/zip.js");
const t = (w, h, fit = "cover", no = false) => ({
  ...M.make("dst", "Example", w, h, fit),
  noUpscale: no,
});
test("pan cross-section at left, center and right", () => {
  for (let [x, left] of [
    [0, 0],
    [0.5, 100],
    [1, 200],
  ]) {
    let g = M.geometry(300, 100, t(100, 100), [x, 0]);
    assert.deepEqual(
      [g.sx, g.sy, g.sw, g.sh, g.dw, g.dh],
      [left, 0, 100, 100, 100, 100],
    );
  }
});
test("contain adds centered matte, ignores focus", () => {
  const g = M.geometry(300, 100, t(200, 200, "contain"), [0.3, 0.7]);
  assert.equal(g.dx, 0);
  assert.ok(Math.abs(g.dy - 200 / 3) < 1e-10);
  assert.equal(g.sw, 300);
  assert.equal(g.visible, 1);
  assert.deepEqual(g, M.geometry(300, 100, t(200, 200, "contain"), [1, 0]));
});
test("no-upscale uses actual source-to-target scale, including contain", () => {
  assert.equal(
    M.geometry(160, 90, t(400, 100, "contain", true), [0.5, 0.5]).blocked,
    true,
  );
  assert.equal(
    M.geometry(160, 110, t(400, 100, "contain", true), [0.5, 0.5]).blocked,
    false,
  );
  assert.equal(
    M.geometry(400, 100, t(400, 100, "cover", true), [0.5, 0.5]).blocked,
    false,
  );
});
test("geometry agrees with independent aspect-ratio oracle at 8,100 placements", () => {
  const D = [16, 31, 57, 113, 274, 409];
  let checks = 0;
  for (const a of D)
    for (const b of D)
      for (const c of D.slice(0, 5))
        for (const d of D.slice(0, 5))
          for (const x of [0, 0.37, 1])
            for (const y of [0, 0.63, 1]) {
              let g = M.geometry(a, b, t(c, d), [x, y]);
              const width = Math.min(a, (b * c) / d),
                height = Math.min(b, (a * d) / c);
              assert.ok(
                Math.abs(g.sw - width) < 1e-6 && Math.abs(g.sh - height) < 1e-6,
              );
              assert.ok(
                g.sx >= 0 &&
                  g.sy >= 0 &&
                  g.sx + g.sw <= a + 1e-6 &&
                  g.sy + g.sh <= b + 1e-6,
              );
              assert.ok(
                g.sx <= a * x + 1e-6 &&
                  g.sx + g.sw >= a * x - 1e-6 &&
                  g.sy <= b * y + 1e-6 &&
                  g.sy + g.sh >= b * y - 1e-6,
              );
              checks++;
            }
  assert.equal(checks, 8100);
});
test("invalid recipe rejection, foreign IDs, missing bounds, duplicate outputs", () => {
  let base = t(200, 200);
  for (const edit of [
    { id: "__proto__" },
    { format: "constructor" },
    { h: 0 },
    { w: NaN },
    { fit: "stretch" },
    { quality: 9 },
    { bg: "red" },
    { w: 4096, h: 4096 },
    { name: " " },
    { noUpscale: 3 },
  ])
    assert.throws(() => M.target({ ...base, ...edit }));
  assert.throws(() => M.kit({ name: "kit", targets: [base, base] }));
  assert.throws(() => M.kit({ name: "kit", targets: [] }));
  for (const p of [[0, Infinity], null, [], [1, 4], [".4", 0]])
    assert.throws(() => M.point(p));
});
test("user-controlled titles cannot become HTML, traversal or duplicate output paths", () => {
  const a = M.outputPath(0, "../../A.JPG", 0, { ...t(20, 20), name: "../art" }),
    b = M.outputPath(1, "A.JPG", 0, { ...t(20, 20), name: "art" });
  assert.match(a, /^01-a\/01-art\.jpg$/);
  assert.notEqual(a, b);
  assert.equal(M.escape('<x & "T">'), "&lt;x &amp; &quot;T&quot;&gt;");
});
test("ZIP: standard CRC, traversal / huge / collision rejection, proper binary headers", async () => {
  assert.equal(Z.crc(Buffer.from("123456789")), 0xcbf43926);
  for (const path of ["x/../bad", "/abs", "a\\b", "", "x/", "C:pat"])
    await assert.rejects(Z.pack([[path, new Blob(["ok"])]]));
  await assert.rejects(
    Z.pack([
      ["a", new Blob()],
      ["a", new Blob()],
    ]),
  );
  let x = Buffer.from(
    await (await Z.pack([["é.txt", new Blob(["hi"])]])).arrayBuffer(),
  );
  assert.equal(x.readUInt32LE(), 0x04034b50);
  assert.equal(x.readUInt32LE(x.length - 22), 0x06054b50);
  assert.equal(x.readUInt16LE(x.length - 12), 1);
});
test("presets are valid; output paths cannot collide even for equal labels", () => {
  M.presets.forEach((k) => assert.equal(M.kit(k).targets.length, 3));
  assert.notEqual(
    M.outputPath(0, "両.jpg", 0, t(20, 20)),
    M.outputPath(0, "両.jpg", 1, t(20, 20)),
  );
});
