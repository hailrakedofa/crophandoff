/* Pure pipeline. Shared by previews, exports and node tests. */
(function (scope) {
  "use strict";
  const LIMIT = {
    items: 24,
    kits: 12,
    targets: 8,
    dim: 4096,
    targetArea: 8388608,
    sourceArea: 30000000,
    batchArea: 96000000,
    bytes: 48 * 1024 * 1024,
    output: 64 * 1024 * 1024,
  };
  const formats = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" },
    ext = { jpeg: "jpg", png: "png", webp: "webp" };
  function boundedInt(n, lo, hi, name) {
    if (!Number.isInteger(n) || n < lo || n > hi)
      throw Error(name + " must be between " + lo + " and " + hi);
    return n;
  }
  function name(s) {
    if (typeof s !== "string" || !s.trim() || s.trim().length > 72)
      throw Error("Names must be 1–72 characters.");
    return s.trim();
  }
  function id() {
    return (
      "c" +
      (crypto.randomUUID
        ? crypto.randomUUID()
        : Date.now().toString(36) + Math.random().toString(36).slice(2))
    );
  }
  function validId(s) {
    return (
      typeof s === "string" &&
      /^[a-zA-Z][a-zA-Z\d-]{0,60}$/.test(s) &&
      !["constructor", "__proto__", "prototype"].includes(s)
    );
  }
  function target(v) {
    if (!v || !validId(v.id)) throw Error("Invalid output ID.");
    let w = boundedInt(v.w, 16, LIMIT.dim, "Width"),
      h = boundedInt(v.h, 16, LIMIT.dim, "Height");
    if (w * h > LIMIT.targetArea)
      throw Error("Output must be at most 8 megapixels.");
    if (
      !Object.hasOwn(formats, v.format) ||
      !["cover", "contain"].includes(v.fit) ||
      !/^#[0-9a-f]{6}$/i.test(v.bg) ||
      typeof v.noUpscale !== "boolean"
    )
      throw Error("Invalid output settings.");
    return {
      id: v.id,
      name: name(v.name),
      w,
      h,
      format: v.format,
      fit: v.fit,
      bg: v.bg,
      quality: boundedInt(v.quality, 10, 100, "Quality"),
      noUpscale: v.noUpscale,
    };
  }
  function kit(v) {
    if (
      !v ||
      !Array.isArray(v.targets) ||
      v.targets.length < 1 ||
      v.targets.length > LIMIT.targets
    )
      throw Error("A kit needs 1–8 outputs.");
    let targets = v.targets.map(target);
    if (new Set(targets.map((t) => t.id)).size !== targets.length)
      throw Error("Duplicate output ID.");
    return { name: name(v.name), targets };
  }
  function make(id, n, w, h, fit = "cover", format = "jpeg") {
    return target({
      id,
      name: n,
      w,
      h,
      fit,
      format,
      quality: 88,
      bg: "#eeeae1",
      noUpscale: false,
    });
  }
  const presets = [
    {
      name: "Editorial desk",
      targets: [
        make("lead", "Article lead", 1280, 720),
        make("square", "Feed square", 900, 900),
        make("portrait", "Portrait card", 720, 1080),
      ],
    },
    {
      name: "Shop launch",
      targets: [
        make("hero", "Store banner", 1440, 600),
        make("tile", "Catalog tile", 1000, 1000, "contain"),
        make("detail", "Listing detail", 800, 1000),
      ],
    },
    {
      name: "Newsletter",
      targets: [
        make("mast", "Masthead", 1200, 480),
        make("story", "Story thumbnail", 480, 360),
        make("promo", "Sidebar", 400, 600),
      ],
    },
  ];
  function point(v) {
    if (
      !Array.isArray(v) ||
      v.length !== 2 ||
      !v.every((n) => typeof n === "number" && isFinite(n) && n >= 0 && n <= 1)
    )
      throw Error("Invalid focal point.");
    return v.slice();
  }
  function geometry(sw, sh, t, p) {
    if (!Number.isInteger(sw) || !Number.isInteger(sh) || sw < 1 || sh < 1)
      throw Error("Invalid source.");
    const [fx, fy] = point(p);
    const cover = t.fit === "cover";
    const scale = cover
      ? Math.max(t.w / sw, t.h / sh)
      : Math.min(t.w / sw, t.h / sh);
    const cw = cover ? Math.min(sw, t.w / scale) : sw,
      ch = cover ? Math.min(sh, t.h / scale) : sh,
      dx = cover ? 0 : (t.w - sw * scale) / 2,
      dy = cover ? 0 : (t.h - sh * scale) / 2;
    return {
      sx: Math.max(0, Math.min(sw - cw, fx * sw - cw / 2)),
      sy: Math.max(0, Math.min(sh - ch, fy * sh - ch / 2)),
      sw: cw,
      sh: ch,
      dx,
      dy,
      dw: cover ? t.w : sw * scale,
      dh: cover ? t.h : sh * scale,
      blocked: t.noUpscale && scale > 1 + 1e-9,
      upscale: scale > 1 + 1e-9,
      visible: (cw * ch) / (sw * sh),
    };
  }
  function filename(s) {
    let b = s
      .replace(/\.(?:jpe?g|png|webp)$/i, "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 55)
      .toLowerCase();
    return b || "asset";
  }
  function outputPath(i, s, j, t) {
    return (
      (i + 1).toString().padStart(2, "0") +
      "-" +
      filename(s) +
      "/" +
      (j + 1).toString().padStart(2, "0") +
      "-" +
      filename(t.name) +
      "." +
      ext[t.format]
    );
  }
  function escape(s) {
    return String(s).replace(
      /[&<>"']/g,
      (m) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[m],
    );
  }
  const api = {
    LIMIT,
    formats,
    ext,
    boundedInt,
    name,
    id,
    validId,
    target,
    kit,
    make,
    presets,
    point,
    geometry,
    filename,
    outputPath,
    escape,
  };
  if (typeof module !== "undefined") module.exports = api;
  scope.CropModel = api;
})(globalThis);
