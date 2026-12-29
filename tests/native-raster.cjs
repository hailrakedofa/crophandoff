/* Optional QA oracle: install @napi-rs/canvas only in a separate test environment. */
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const native = require("@napi-rs/canvas"),
  M = require("../src/model.js"),
  Z = require("../src/zip.js");
global.CropModel = M;
function canvas() {
  let c = native.createCanvas(1, 1);
  c.toBlob = (fn, mime, quality) => {
    let fmt = mime.split("/")[1];
    c.encode(fmt, Math.round(quality * 100)).then((b) =>
      fn(new Blob([b], { type: mime })),
    );
  };
  return c;
}
global.document = {
  createElement: (tag) => {
    assert.equal(tag, "canvas");
    return canvas();
  },
};
require("../src/render.js");
const R = global.CropRender;
(async () => {
  const out = process.argv[2];
  if (!out) throw Error("Usage: node native-raster.cjs OUT.zip");
  let original = native.createCanvas(300, 100),
    ctx = original.getContext("2d");
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = ["#ff0000", "#00ff00", "#0000ff"][i];
    ctx.fillRect(i * 100, 0, 100, 100);
  }
  const im = await native.loadImage(original.toBuffer("image/png"));
  Object.defineProperty(im, "naturalWidth", { value: 300 });
  Object.defineProperty(im, "naturalHeight", { value: 100 });
  let files = [];
  for (const [n, p, f, mime] of [
    ["left", [0, 0], "cover", "png"],
    ["middle", [0.5, 0.5], "cover", "jpeg"],
    ["right", [1, 1], "cover", "webp"],
    ["letterbox", [1, 1], "contain", "png"],
  ]) {
    let t = M.make(n, n, 100, 100, f, mime);
    t.bg = "#cc00cc";
    const c = R.canvas(t.w, t.h);
    let g = R.paint(c, im, t, p);
    let b = await R.toBlob(c, M.formats[mime], 0.95);
    files.push([M.outputPath(0, "bands.png", files.length, t), b]);
  }
  for (let i = 0; i < 2; i++) {
    let d = await R.demo(i);
    assert.ok(d.size > 5000);
    files.push(["demo" + i + ".png", d]);
  }
  let pack = await Z.pack(files);
  fs.writeFileSync(out, Buffer.from(await pack.arrayBuffer()));
  console.log(
    "Exported 6 real raster images in ZIP using shipped model, paint, encode and archive routines",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
