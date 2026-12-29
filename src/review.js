/* Review marks belong to the exact recipe and effective crop, not simply to a filename. */
(function (root) {
  const M = root.CropModel;
  function revision(p, kit) {
    return JSON.stringify([
      kit.name,
      p.alt || "",
      p.credit || "",
      kit.targets.map((t) => [
        t.id,
        t.name,
        t.w,
        t.h,
        t.fit,
        t.format,
        t.quality,
        t.bg,
        t.noUpscale,
        ...(p.overrides[t.id] || p.point),
      ]),
    ]);
  }
  function approved(p, kit) {
    return (
      typeof p.proofRevision === "string" &&
      p.proofRevision === revision(p, kit)
    );
  }
  function findings(p, kit) {
    return kit.targets.map((t) => {
      const g = M.geometry(
        p.im.naturalWidth,
        p.im.naturalHeight,
        t,
        p.overrides[t.id] || p.point,
      );
      return {
        t,
        g,
        alert: g.blocked
          ? "Will skip: no upscaling"
          : g.upscale
            ? "Will enlarge source"
            : g.visible < 0.35
              ? "Tight crop: " + Math.round(g.visible * 100) + "% visible"
              : "",
      };
    });
  }
  const api = { revision, approved, findings };
  if (typeof module !== "undefined") module.exports = api;
  root.CropReview = api;
})(globalThis);
