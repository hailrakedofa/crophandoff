(() => {
  "use strict";
  const M = CropModel,
    R = CropRender,
    Z = CropZip,
    $ = (id) => document.getElementById(id),
    q = (s) => document.querySelector(s),
    copy = (v) => structuredClone(v),
    T = M.LIMIT;
  const S = {
    kit: copy(M.presets[0]),
    kits: [],
    photos: [],
    photoId: null,
    targetId: "lead",
    scope: "all",
  };
  let busy = false,
    cancelJob = false,
    timer,
    saveTimer,
    writeChain = Promise.resolve(),
    rev = 0,
    committedRev = 0,
    diskVersion = null,
    mode = "loading", // loading/read-error/ready/write-error/conflict/temporary
    sampleDesk = false,
    bootInFlight = false,
    canvasMode = "source";
  const photo = () => S.photos.find((p) => p.id === S.photoId),
    target = () =>
      S.kit.targets.find((t) => t.id === S.targetId) || S.kit.targets[0],
    effective = (p, t) => p.overrides[t.id] || p.point;
  function el(tag, text, cls) {
    let n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function button(root, label, fun, cls = "") {
    let b = el("button", label, cls);
    b.type = "button";
    b.onclick = safe(fun);
    root.append(b);
    return b;
  }
  function say(s) {
    clearTimeout(timer);
    $("status").textContent = s;
    if (s) timer = setTimeout(() => ($("status").textContent = ""), 6500);
  }
  function fail(e) {
    const s = e?.message || String(e);
    say(s);
    const msg = $("dialogError");
    if (msg) msg.textContent = s;
  }
  function safe(f) {
    return async (ev) => {
      try {
        await f(ev);
      } catch (e) {
        fail(e);
      }
    };
  }
  const blob64 = (b) =>
    new Promise((yes, no) => {
      let r = new FileReader();
      r.onload = () => yes(r.result.split(",")[1]);
      r.onerror = () => no(Error("Could not read image"));
      r.readAsDataURL(b);
    });
  function snap() {
    return {
      kind: "crophandoff-desk",
      version: 1,
      kit: copy(S.kit),
      kits: copy(S.kits),
      photos: S.photos.map(({ im, url, ...p }) => structuredClone(p)),
      photoId: S.photoId,
      targetId: S.targetId,
      sampleDesk,
    };
  }
  const editable = () => !["loading", "read-error"].includes(mode);
  function storageState(next, message) {
    mode = next;
    $("desk").inert = !editable();
    $("saved").textContent = message;
    const banner = $("storageNotice"),
      actions = $("storageActions");
    actions.replaceChildren();
    $("storageMessage").textContent = message;
    banner.hidden = next === "ready";
    if (next === "read-error") {
      $("storageMessage").textContent =
        message +
        " Nothing was written. Retry, or work in a temporary desk that cannot overwrite local storage.";
      button(actions, "Retry opening local desk", boot, "primary");
      button(actions, "Open temporary desk", async () => {
        if (
          mode !== "read-error" ||
          !confirm(
            "Open a new temporary desk without touching saved local data? It will not auto-save. Keep a manual backup.",
          )
        )
          return;
        storageState("loading", "Opening temporary desk…");
        try {
          S.photos.forEach(release);
          Object.assign(S, {
            photos: [],
            kits: [],
            kit: copy(M.presets[0]),
            photoId: null,
            targetId: "lead",
            scope: "all",
          });
          sampleDesk = false;
          draw();
          rev++;
          storageState(
            "temporary",
            "Temporary desk · not saved locally. Back up before closing.",
          );
        } catch (e) {
          storageState("read-error", "Could not open temporary desk.");
          fail(e);
        }
      });
    }
    if (next === "write-error") {
      $("storageMessage").textContent =
        message +
        " Your edits are still open. Keep a manual backup or retry without overwriting another desk.";
      button(
        actions,
        "Retry saving",
        async () => {
          if (mode !== "write-error") return;
          storageState("ready", "Retrying local save…");
          await flush();
        },
        "primary",
      );
    }
    if (["write-error", "conflict", "temporary"].includes(next)) {
      button(actions, "Download desk backup", backup);
      button(actions, "Reload saved desk", () => {
        if (
          rev !== committedRev &&
          !confirm(
            "Reload the saved desk? Uncommitted changes in this window will be lost unless you downloaded a backup.",
          )
        )
          return;
        location.reload();
      });
    }
    updateDialogStorageStatus();
  }
  function updateDialogStorageStatus() {
    const warning = $("dialogStorageWarning");
    if (!warning) return;
    warning.hidden = !["write-error", "conflict", "temporary"].includes(mode);
    warning.textContent = warning.hidden
      ? ""
      : $("storageMessage").textContent +
        " Close this dialog to use recovery actions.";
  }
  function dirty() {
    if (!editable()) return;
    rev++;
    if (mode !== "ready") return;
    clearTimeout(saveTimer);
    $("saved").textContent = "Saving on this device…";
    saveTimer = setTimeout(flush, 180);
  }
  function flush() {
    clearTimeout(saveTimer);
    if (mode !== "ready" || rev === committedRev) return writeChain;
    // The queued work checks state and captures the latest revision only when
    // it actually starts. On any failure all later queued writes stop.
    writeChain = writeChain.then(async () => {
      if (mode !== "ready" || rev === committedRev) return;
      const t = rev;
      try {
        const v = snap();
        diskVersion = await CropDB.save(v, diskVersion);
        committedRev = t;
        if (t === rev) $("saved").textContent = "Saved on this device";
      } catch (e) {
        if (e?.name === "DeskConflict")
          storageState(
            "conflict",
            "Another desk changed local storage · saving stopped. Download a backup of this window before reloading.",
          );
        else
          storageState(
            "write-error",
            "Local save failed · edits are not saved (" +
              (e?.name || "storage error") +
              ")",
          );
      }
    });
    return writeChain;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  addEventListener("beforeunload", (e) => {
    if (editable() && rev !== committedRev) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  async function inputBlob(f) {
    if (!(f instanceof Blob) || !f.size || f.size > T.bytes)
      throw Error("A source is empty or too large.");
    const a = new Uint8Array(await f.slice(0, 12).arrayBuffer());
    let type =
      a[0] === 255 && a[1] === 216 && a[2] === 255
        ? "image/jpeg"
        : a[0] === 137 && a[1] === 80 && a[2] === 78 && a[3] === 71
          ? "image/png"
          : String.fromCharCode(...a.slice(0, 4)) === "RIFF" &&
              String.fromCharCode(...a.slice(8, 12)) === "WEBP"
            ? "image/webp"
            : null;
    if (!type) throw Error("Choose a JPG, PNG or WebP raster image.");
    const [width, height] = CropHeaders.dimensions(
      new Uint8Array(await f.slice(0, 1024 * 1024).arrayBuffer()),
      type,
    );
    if (width * height > T.sourceArea || width > 32768 || height > 32768)
      throw Error("Source exceeds 30 megapixels or 32,768 pixels on one side.");
    await CropHeaders.requireStill(f, type);
    return f.type === type ? f : f.slice(0, f.size, type);
  }
  async function ready(p) {
    if (
      !M.validId(p.id) ||
      !p.name ||
      typeof p.name !== "string" ||
      p.name.length > 180
    )
      throw Error("Invalid source entry.");
    const blob = await inputBlob(p.blob),
      im = await R.load(blob);
    if (im.naturalWidth * im.naturalHeight > T.sourceArea)
      throw Error("Source exceeds 30 megapixels.");
    let overrides = Object.create(null);
    if (
      !p.overrides ||
      typeof p.overrides !== "object" ||
      Array.isArray(p.overrides) ||
      Object.keys(p.overrides).length > 100
    )
      throw Error("Invalid crop overrides.");
    for (const [k, v] of Object.entries(p.overrides)) {
      if (!M.validId(k)) throw Error("Invalid crop output ID.");
      overrides[k] = M.point(v);
    }
    return {
      id: p.id,
      name: p.name,
      point: M.point(p.point),
      alt: typeof p.alt === "string" ? p.alt.slice(0, 500) : "",
      credit: typeof p.credit === "string" ? p.credit.slice(0, 160) : "",
      noteDraft:
        p.noteDraft &&
        typeof p.noteDraft.alt === "string" &&
        typeof p.noteDraft.credit === "string"
          ? {
              alt: p.noteDraft.alt.slice(0, 500),
              credit: p.noteDraft.credit.slice(0, 160),
            }
          : null,
      proofRevision:
        typeof p.proofRevision === "string"
          ? p.proofRevision.slice(0, 10000)
          : "",
      overrides,
      blob,
      im,
      url: URL.createObjectURL(blob),
    };
  }
  function release(p) {
    URL.revokeObjectURL(p.url);
    p.im.src = "";
  }
  function checkBudget(ps, b = 0, a = 0) {
    if (
      ps.length > T.items ||
      ps.reduce((v, p) => v + p.blob.size, b) > T.bytes ||
      ps.reduce((v, p) => v + p.im.naturalWidth * p.im.naturalHeight, a) >
        T.batchArea
    )
      throw Error(
        "Desk limit: 24 photos, 48 MiB compressed, 96 megapixels total.",
      );
  }
  async function restore(v, encoded = false) {
    if (
      v?.kind !== "crophandoff-desk" ||
      v.version !== 1 ||
      !Array.isArray(v.photos) ||
      v.photos.length > T.items ||
      !Array.isArray(v.kits) ||
      v.kits.length > T.kits
    )
      throw Error("Not a supported CropHandoff desk backup.");
    const kit = M.kit(v.kit),
      kits = v.kits.map(M.kit),
      ps = [];
    let bytes = 0;
    try {
      for (let row of v.photos) {
        if (encoded) {
          if (
            typeof row?.data !== "string" ||
            row.data.length > Math.ceil(T.bytes / 3) * 4 ||
            typeof row.type !== "string"
          )
            throw Error("Invalid source data.");
          let raw = atob(row.data);
          bytes += raw.length;
          if (bytes > T.bytes) throw Error("Backup exceeds the source limit.");
          let arr = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
          row = { ...row, blob: new Blob([arr], { type: row.type }) };
        }
        let p = await ready(row);
        ps.push(p);
        checkBudget(ps);
      }
      if (new Set(ps.map((p) => p.id)).size !== ps.length)
        throw Error("Duplicate source IDs.");
    } catch (e) {
      ps.forEach(release);
      throw e;
    }
    S.photos.forEach(release);
    S.photos = ps;
    S.kit = kit;
    S.kits = kits;
    S.photoId = ps.some((p) => p.id === v.photoId) ? v.photoId : ps[0]?.id;
    S.targetId =
      kit.targets.find((t) => t.id === v.targetId)?.id || kit.targets[0].id;
    S.scope = "all";
    sampleDesk = v.sampleDesk === true;
    draw();
  }
  async function addFiles(fs) {
    if (!editable() || busy || !fs.length) return;
    busy = true;
    draw();
    let added = 0,
      errors = [];
    try {
      for (const [index, file] of fs.entries()) {
        $("sourceActivity").textContent =
          "Reading photo " + (index + 1) + " of " + fs.length + "…";
        let p;
        try {
          const prior = sampleDesk ? [] : S.photos;
          if (
            prior.length >= T.items ||
            file.size + prior.reduce((a, x) => a + x.blob.size, 0) > T.bytes
          )
            throw Error("Desk is full.");
          p = await ready({
            id: M.id(),
            name: file.name.slice(0, 180),
            blob: file,
            point: [0.5, 0.5],
            overrides: {},
          });
          checkBudget([...prior, p]);
          if (sampleDesk) {
            S.photos.forEach(release);
            S.photos = [];
            sampleDesk = false;
          }
          S.photos.push(p);
          if (!added) S.photoId = p.id;
          added++;
        } catch (e) {
          if (p && !S.photos.includes(p)) release(p);
          errors.push(file.name + ": " + e.message);
        }
      }
    } finally {
      busy = false;
      $("files").value = "";
      draw();
      if (added) {
        dirty();
        await flush();
      }
      say(
        added +
          " added." +
          (errors.length ? " Not added: " + errors.slice(0, 2).join("; ") : ""),
      );
    }
  }
  function selectedPoint(p, t) {
    return S.scope === "one" ? effective(p, t) : p.point;
  }
  function refreshReviewCount() {
    $("counts").textContent =
      S.photos.length +
      " photos · " +
      S.kit.targets.length +
      " placements each · " +
      S.photos.filter((p) => !p.noteDraft && CropReview.approved(p, S.kit))
        .length +
      " reviewed";
  }
  function setPoint(v, commit = true) {
    let p = photo(),
      t = target();
    if (!p || busy) return;
    if (S.scope === "one") p.overrides[t.id] = M.point(v);
    else p.point = M.point(v);
    updateStage();
    renderProofs();
    refreshReviewCount();
    renderSourceStates();
    if (commit) dirty();
  }
  function setTarget(id, focusCard = true) {
    if (busy || !editable()) return;
    S.targetId = id;
    draw();
    // The proof cards are rebuilt, so keep keyboard navigation on the newly
    // selected card instead of leaving document.body focused.
    if (focusCard)
      q('#proofs .card[aria-pressed="true"]')?.focus({ preventScroll: true });
    dirty();
  }
  function updateStage() {
    let p = photo(),
      t = target();
    $("imBox").hidden = !p || canvasMode !== "source";
    $("frameBox").hidden = !p || canvasMode !== "frame";
    $("empty").hidden = !!p;
    $("sourceView").setAttribute("aria-pressed", canvasMode === "source");
    $("outputView").setAttribute("aria-pressed", canvasMode === "frame");
    $("activeTarget").textContent = "Focal point · " + t.name;
    $("placementSelect").value = t.id;
    $("placementSelect").disabled = busy || !p;
    $("targetSpec").textContent =
      t.w +
      " × " +
      t.h +
      " px · " +
      t.format.toUpperCase() +
      " · " +
      (t.fit === "cover" ? "Crop to fill" : "Fit with matte");
    for (let k of [
      "fx",
      "fy",
      "scope",
      "reset",
      "remove",
      "sourceView",
      "outputView",
    ])
      $(k).disabled = !p || busy;
    if (!p) {
      $("stageImage").removeAttribute("src");
      $("photoTitle").textContent = "Empty tray";
      $("photoInfo").textContent = "";
      $("hint").textContent = "Select a source photo first.";
      $("canvasHelp").textContent = "Add or drop still images to begin.";
      $("frameStatus").textContent = "";
      return;
    }
    $("photoTitle").textContent = p.name;
    $("photoInfo").textContent = p.im.naturalWidth + " × " + p.im.naturalHeight;
    if ($("stageImage").getAttribute("src") !== p.url)
      $("stageImage").src = p.url;
    let [x, y] = selectedPoint(p, t);
    $("scope").value = S.scope;
    for (const [k, f] of [
      ["x", x],
      ["y", y],
    ]) {
      $("f" + k).value = Math.round(f * 100);
      $("o" + k).textContent = Math.round(f * 100) + "%";
    }
    $("pin").style.left = x * 100 + "%";
    $("pin").style.top = y * 100 + "%";
    const g = M.geometry(
        p.im.naturalWidth,
        p.im.naturalHeight,
        t,
        effective(p, t),
      ),
      style = $("cropRect").style;
    for (const [key, n] of [
      ["left", g.sx / p.im.naturalWidth],
      ["top", g.sy / p.im.naturalHeight],
      ["width", g.sw / p.im.naturalWidth],
      ["height", g.sh / p.im.naturalHeight],
    ])
      style[key] = n * 100 + "%";
    $("hint").textContent =
      S.scope === "all" && p.overrides[t.id]
        ? "This output has its own focal point."
        : S.scope === "one"
          ? "Only this output changes."
          : "Click the subject or use the sliders.";
    $("canvasHelp").textContent =
      canvasMode === "source"
        ? "Click the subject to position the crop. Shaded areas are excluded from this placement."
        : "Framed composition preview, not a compression or colour-management proof. Use X/Y controls to move the crop.";
    $("frameStatus").textContent = g.blocked
      ? "Will be skipped: no upscaling"
      : (g.upscale ? "Enlarged · " : "") +
        (t.fit === "cover"
          ? Math.round(g.visible * 100) + "% of source"
          : "Full source");
    if (canvasMode === "frame") {
      const c = $("frameCanvas"),
        scale = Math.min(1, 1000 / Math.max(t.w, t.h));
      c.width = Math.max(1, Math.round(t.w * scale));
      c.height = Math.max(1, Math.round(t.h * scale));
      R.paint(c, p.im, t, effective(p, t));
      c.setAttribute(
        "aria-label",
        "Framed output preview: " +
          t.name +
          ", " +
          t.w +
          " by " +
          t.h +
          " pixels" +
          (g.blocked ? ", will be skipped" : ""),
      );
    }
  }
  function renderProofs() {
    const area = $("proofs");
    area.replaceChildren();
    let p = photo();
    for (const t of S.kit.targets) {
      let b = el("button", undefined, "card");
      b.setAttribute("aria-pressed", t.id === target().id);
      b.disabled = busy;
      b.onclick = () => setTarget(t.id);
      let c = R.canvas(
        Math.max(1, Math.round((130 * t.w) / Math.max(t.w, t.h))),
        Math.max(1, Math.round((130 * t.h) / Math.max(t.w, t.h))),
      );
      c.setAttribute("aria-hidden", "true");
      b.append(c);
      let txt = el("span", t.name);
      txt.append(
        el("small", t.w + " × " + t.h + " · " + t.format.toUpperCase()),
      );
      if (p) {
        let f = R.paint(c, p.im, t, effective(p, t));
        txt.append(
          el(
            "small",
            f.blocked
              ? "Skipped · no upscale"
              : (t.fit === "cover"
                  ? Math.round(f.visible * 100) + "% of photo"
                  : "Full photo") +
                  (f.upscale ? " · enlarged" : "") +
                  (p.overrides[t.id] ? " · custom focus" : ""),
            f.blocked ? "warn" : undefined,
          ),
        );
      }
      b.append(txt);
      area.append(b);
    }
  }
  function sourceState(p) {
    return p.noteDraft
      ? "Note draft"
      : CropReview.approved(p, S.kit)
        ? "Reviewed"
        : "Not reviewed";
  }
  function renderSourceStates() {
    const tiles = $("sources").querySelectorAll(".source");
    S.photos.forEach((p, i) => {
      const status = tiles[i]?.querySelector(".source-state");
      if (status) status.textContent = sourceState(p);
    });
  }
  function selectPhoto(id, focusTile = false) {
    if (busy || !editable() || !S.photos.some((p) => p.id === id)) return;
    S.photoId = id;
    draw();
    const tile = q('#sources .source[aria-pressed="true"]');
    if (focusTile) tile?.focus({ preventScroll: true });
    tile?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "auto",
    });
    dirty();
  }
  function stepPhoto(delta) {
    const index = S.photos.findIndex((p) => p.id === S.photoId) + delta;
    if (S.photos[index]) {
      const origin = document.activeElement;
      selectPhoto(S.photos[index].id);
      if (origin === $("prevPhoto") && origin.disabled)
        $("nextPhoto").focus({ preventScroll: true });
      if (origin === $("nextPhoto") && origin.disabled)
        $("prevPhoto").focus({ preventScroll: true });
    }
  }
  function draw() {
    $("add").querySelector("span").textContent = sampleDesk
      ? "Your first import replaces the sample shoot"
      : "JPG, PNG, WebP · or drop here";
    let tray = $("sources"),
      scroll = tray.scrollLeft;
    tray.replaceChildren();
    for (let p of S.photos) {
      let b = el("button", undefined, "source");
      b.setAttribute("aria-pressed", p.id === S.photoId);
      b.disabled = busy;
      let img = el("img");
      img.alt = "";
      img.src = p.url;
      let span = el("span");
      const sourceName = el("span", p.name, "source-name");
      sourceName.title = p.name;
      span.append(
        sourceName,
        el("small", p.im.naturalWidth + " × " + p.im.naturalHeight),
      );
      span.append(el("small", sourceState(p), "source-state"));
      b.append(img, span);
      b.onclick = () => selectPhoto(p.id, true);
      tray.append(b);
    }
    tray.scrollLeft = scroll;
    $("kitSummary").textContent = S.kit.name;
    const placement = $("placementSelect");
    placement.replaceChildren();
    for (const t of S.kit.targets) {
      const option = el("option", t.name);
      option.value = t.id;
      placement.append(option);
    }
    placement.value = target().id;
    $("counts").textContent =
      S.photos.length +
      " photos · " +
      S.kit.targets.length +
      " placements each · " +
      S.photos.filter((p) => !p.noteDraft && CropReview.approved(p, S.kit))
        .length +
      " reviewed";
    $("export").disabled = !S.photos.length || busy;
    for (const id of ["add", "deskMenu", "editKit", "switchKit", "reviewDesk"])
      $(id).disabled = busy;
    const index = S.photos.findIndex((p) => p.id === S.photoId);
    $("prevPhoto").disabled = busy || index <= 0;
    $("nextPhoto").disabled = busy || index < 0 || index >= S.photos.length - 1;
    $("sourcePosition").textContent = index + 1 + " / " + S.photos.length;
    $("sourceActivity").textContent = busy
      ? "Working…"
      : sampleDesk
        ? "Example shoot"
        : S.photos.length
          ? "Source images"
          : "No source images";
    $("sources").setAttribute("aria-busy", busy);
    renderProofs();
    updateStage();
  }
  function popup(title) {
    let d = $("dialog");
    $("dialogTitle").textContent = title;
    let b = $("body");
    b.replaceChildren();
    if (!d.open) d.showModal();
    const storageWarning = el("p", "", "dialog-storage-warning");
    storageWarning.id = "dialogStorageWarning";
    storageWarning.setAttribute("role", "alert");
    b.append(storageWarning);
    updateDialogStorageStatus();
    let err = el("p", "", "error");
    err.id = "dialogError";
    err.setAttribute("role", "alert");
    b.append(err);
    return b;
  }
  function field(parent, label, val, typ = "text") {
    let l = el("label", label),
      i = el("input");
    i.type = typ;
    if (typ === "checkbox") i.checked = val;
    else i.value = val;
    l.append(i);
    parent.append(l);
    return i;
  }
  function select(parent, label, opts, val) {
    let l = el("label", label),
      s = el("select");
    for (let [k, n] of opts) {
      let o = el("option", n);
      o.value = k;
      s.append(o);
    }
    s.value = val;
    l.append(s);
    parent.append(l);
    return s;
  }
  function useKit(k) {
    S.kit = M.kit(k);
    S.targetId = S.kit.targets[0].id;
    draw();
    dirty();
    $("dialog").close();
  }
  function chooser() {
    let b = popup("Production kits");
    b.append(
      el(
        "p",
        "Switch the active output set without changing your originals. Existing crops are remembered for outputs with the same ID.",
      ),
    );
    for (const [heading, vs] of [
      ["Studio defaults", M.presets],
      ["Your saved kits", S.kits],
    ]) {
      b.append(el("h3", heading));
      if (!vs.length)
        b.append(el("p", "Edit the current kit and save a named copy here."));
      for (const [i, k] of vs.entries()) {
        let row = el("div", "", "group");
        let pick = button(row, k.name, () => useKit(k), "opt");
        pick.append(el("small", k.targets.map((t) => t.name).join(" · ")));
        if (vs === S.kits)
          button(row, "Delete saved kit", () => {
            if (
              confirm(
                "Delete saved kit “" +
                  k.name +
                  "”? This does not change the active kit.",
              )
            ) {
              S.kits.splice(i, 1);
              dirty();
              chooser();
            }
          });
        b.append(row);
      }
    }
  }
  function editKit(draft = copy(S.kit)) {
    let b = popup("Edit production kit");
    let title = field(b, "Kit name", draft.name);
    let reads = [];
    function build() {
      return M.kit({ name: title.value, targets: reads.map((f) => f()) });
    }
    draft.targets.forEach((v, idx) => {
      let sec = el("section", undefined, "group");
      sec.append(el("h3", "Output " + (idx + 1)));
      let fs = el("div", undefined, "fields");
      let n = field(fs, "Output name", v.name),
        w = field(fs, "Width (px)", v.w, "number"),
        h = field(fs, "Height (px)", v.h, "number"),
        fmt = select(
          fs,
          "Format",
          [
            ["jpeg", "JPEG"],
            ["webp", "WebP"],
            ["png", "PNG"],
          ],
          v.format,
        ),
        fit = select(
          fs,
          "Composition",
          [
            ["cover", "Crop to fill"],
            ["contain", "Fit with matte"],
          ],
          v.fit,
        ),
        bg = field(fs, "Matte color", v.bg, "color"),
        qual = field(fs, "Quality (10–100)", v.quality, "number"),
        no = field(fs, "Skip if upscaling", v.noUpscale, "checkbox");
      sec.append(fs);
      reads.push(() => ({
        id: v.id,
        name: n.value,
        w: Number(w.value),
        h: Number(h.value),
        format: fmt.value,
        fit: fit.value,
        bg: bg.value,
        quality: Number(qual.value),
        noUpscale: no.checked,
      }));
      if (draft.targets.length > 1)
        button(
          sec,
          "Remove output",
          () => {
            let d = build();
            d.targets.splice(idx, 1);
            editKit(d);
          },
          "quiet",
        );
      b.append(sec);
    });
    if (draft.targets.length < T.targets)
      button(b, "＋ Add output", () => {
        let d = build();
        d.targets.push(M.make(M.id(), "New output", 800, 800));
        editKit(d);
      });
    button(b, "Save as reusable kit", () => {
      const k = build(),
        i = S.kits.findIndex(
          (e) => e.name.toLowerCase() === k.name.toLowerCase(),
        );
      if (i < 0 && S.kits.length >= T.kits)
        throw Error("At most 12 saved kits.");
      if (i < 0) S.kits.push(k);
      else S.kits[i] = k;
      useKit(k);
      say("Kit saved to this device.");
    });
    button(b, "Apply to desk", () => useKit(build()), "primary");
  }
  function download(blob, n) {
    let a = el("a");
    a.href = URL.createObjectURL(blob);
    a.download = n;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  async function backup() {
    let v = snap();
    for (const p of v.photos) {
      p.data = await blob64(p.blob);
      p.type = p.blob.type;
      delete p.blob;
    }
    download(
      new Blob([JSON.stringify(v)], { type: "application/json" }),
      "crophandoff-desk.json",
    );
    say("Backup downloaded, including originals.");
  }
  // A review action rebuilds the contact sheet. Preserve the user's place
  // by source identity and control role, not by a DOM node or filename.
  // If a pointer activation did not focus a row control, keep only scroll.
  const reviewControlOrder = ["description", "credit", "save", "discard", "mark", "inspect"];
  function rememberReviewPosition() {
    const dialog = $("dialog");
    if (!dialog.open || $("dialogTitle").textContent !== "Review desk") return null;
    const active = document.activeElement;
    const row = active?.closest(".review-source");
    const role = active?.dataset.reviewControl;
    const state = { scrollTop: dialog.scrollTop };
    if (row && dialog.contains(row) && reviewControlOrder.includes(role))
      Object.assign(state, {
        photoId: row.dataset.photoId,
        ordinal: Array.from(dialog.querySelectorAll(".review-source")).indexOf(row),
        role,
        y: active.getBoundingClientRect().top,
      });
    return state;
  }
  function restoreReviewPosition(state) {
    if (!state) return;
    const dialog = $("dialog");
    dialog.scrollTop = state.scrollTop;
    if (!state.role) return;
    const rows = Array.from(dialog.querySelectorAll(".review-source"));
    const enabled = (control) =>
      !!control && !control.disabled && control.getClientRects().length > 0;
    const find = (row, role) =>
      Array.from(row?.querySelectorAll("[data-review-control]") || []).find(
        (control) => control.dataset.reviewControl === role && enabled(control),
      );
    const row = rows.find((item) => item.dataset.photoId === state.photoId);
    const cut = reviewControlOrder.indexOf(state.role);
    // Prefer the original photo / action. If the control no longer exists or
    // is disabled, continue in the same photo, then the nearest remaining one.
    const order = [
      state.role,
      ...reviewControlOrder.slice(cut + 1),
      ...reviewControlOrder.slice(0, cut).reverse(),
    ];
    const nearest = rows[Math.min(state.ordinal, rows.length - 1)];
    const control =
      order.map((role) => find(row, role)).find(Boolean) ||
      order.map((role) => find(nearest, role)).find(Boolean) ||
      Array.from(dialog.querySelectorAll("[data-review-control]")).find(enabled) ||
      $("closeDialog");
    control.focus({ preventScroll: true });
    if (control === $("closeDialog")) return;
    // Restore the control's visual position, not just the raw scroll offset:
    // saving a draft can change the height of its wrapping status text.
    const area = dialog.getBoundingClientRect();
    const header = dialog.querySelector("header").getBoundingClientRect();
    const box = control.getBoundingClientRect();
    const y = Math.max(header.bottom + 6,
      Math.min(state.y, area.bottom - box.height - 6));
    dialog.scrollTop += box.top - y;
  }
  function reviewDesk() {
    const position = rememberReviewPosition();
    const b = popup("Review desk");
    b.append(
      el(
        "p",
        "Inspect flagged output sizes, add accessibility/credit notes, then mark each photo reviewed. Changing its crop or recipe invalidates that mark. Note drafts save locally while typing. Save or discard each draft before delivery. Flags are reminders, not automatic exclusions (except “no upscaling”).",
      ),
    );
    if (!S.photos.length) {
      b.append(el("p", "Add a source photo first."));
      restoreReviewPosition(position);
      return;
    }
    for (const p of S.photos) {
      const sec = el("section", undefined, "review-source");
      sec.dataset.photoId = p.id;
      const heading = el("div", undefined, "review-heading");
      const thumb = el("img");
      thumb.alt = "";
      thumb.src = p.url;
      heading.append(
        thumb,
        el(
          "strong",
          p.name +
            " · " +
            (CropReview.approved(p, S.kit) ? "reviewed" : "not reviewed"),
        ),
      );
      sec.append(heading);
      const contact = el("div", undefined, "review-contact");
      for (const t of S.kit.targets) {
        const tile = el("figure");
        const c = R.canvas(
          Math.max(1, Math.round((120 * t.w) / Math.max(t.w, t.h))),
          Math.max(1, Math.round((120 * t.h) / Math.max(t.w, t.h))),
        );
        c.setAttribute("aria-hidden", "true");
        const g = R.paint(c, p.im, t, effective(p, t));
        tile.append(
          c,
          el(
            "figcaption",
            t.name + (g.blocked ? " · skipped" : ""),
            g.blocked ? "warn" : "",
          ),
        );
        contact.append(tile);
      }
      sec.append(contact);
      const flags = CropReview.findings(p, S.kit).filter((f) => f.alert);
      if (flags.length) {
        let ul = el("ul");
        for (const f of flags) ul.append(el("li", f.t.name + ": " + f.alert));
        sec.append(ul);
      } else sec.append(el("p", "No crop-size warnings."));
      let alt = field(
          sec,
          "Image description for the delivery",
          p.noteDraft?.alt ?? p.alt ?? "",
        ),
        credit = field(
          sec,
          "Photo credit (optional)",
          p.noteDraft?.credit ?? p.credit ?? "",
        );
      alt.maxLength = 500;
      credit.maxLength = 160;
      alt.dataset.reviewControl = "description";
      credit.dataset.reviewControl = "credit";
      const pending = el(
        "p",
        p.noteDraft
          ? "Uncommitted note draft (kept locally)"
          : "Notes are up to date.",
      );
      pending.setAttribute("role", "status");
      sec.append(pending);
      function captureDraft() {
        const current = {
          alt: alt.value.slice(0, 500),
          credit: credit.value.slice(0, 160),
        };
        p.noteDraft =
          current.alt === (p.alt || "") && current.credit === (p.credit || "")
            ? null
            : current;
        pending.textContent = p.noteDraft
          ? "Uncommitted note draft (kept locally)"
          : "Notes are up to date.";
        renderSourceStates();
        refreshReviewCount();
        dirty();
      }
      alt.oninput = credit.oninput = captureDraft;
      function notes() {
        p.alt = alt.value.trim().slice(0, 500);
        p.credit = credit.value.trim().slice(0, 160);
        p.noteDraft = null;
      }
      button(sec, "Save notes", () => {
        notes();
        dirty();
        draw();
        reviewDesk();
      }).dataset.reviewControl = "save";
      button(
        sec,
        "Discard note draft",
        () => {
          p.noteDraft = null;
          dirty();
          reviewDesk();
        },
        "quiet",
      ).dataset.reviewControl = "discard";
      button(sec, "Mark reviewed", () => {
        notes();
        p.proofRevision = CropReview.revision(p, S.kit);
        dirty();
        draw();
        reviewDesk();
      }).dataset.reviewControl = "mark";
      button(sec, "Inspect crop", () => {
        notes();
        S.photoId = p.id;
        if (flags[0]) S.targetId = flags[0].t.id;
        dirty();
        draw();
        $("dialog").close();
        $("editor").focus();
      }).dataset.reviewControl = "inspect";
      b.append(sec);
    }
    let ex = button(
      b,
      "Export reviewed photos only",
      () => delivery(true),
      "primary",
    );
    ex.disabled = !S.photos.some((p) => CropReview.approved(p, S.kit));
    restoreReviewPosition(position);
  }
  function menu() {
    const b = popup("Workspace");
    b.append(
      el(
        "p",
        "No account or server. Separate tabs cannot silently replace a newer saved desk. Close older versions of CropHandoff first. Automatic saves belong to this browser and may not survive clearing site data or moving the app. Back up before either.",
      ),
    );
    button(b, "Back up desk + original images", backup);
    button(b, "Restore desk backup", () => {
      $("restoreInput").value = "";
      $("restoreInput").click();
    });
    b.append(el("h3", "Reusable recipes"));
    button(b, "Export active kit as JSON", () =>
      download(
        new Blob(
          [
            JSON.stringify(
              { kind: "crophandoff-kit", version: 1, kit: S.kit },
              null,
              2,
            ),
          ],
          { type: "application/json" },
        ),
        "crophandoff-kit.json",
      ),
    );
    button(b, "Import kit JSON", () => {
      $("restoreInput").value = "";
      $("restoreInput").click();
    });
    button(b, "Choose a kit", chooser);
    b.append(el("h3", "Start over"));
    button(b, "Clear source tray", () => {
      if (
        !S.photos.length ||
        !confirm(
          "Remove all source images from this desk? Keep a backup if you need them.",
        )
      )
        return;
      S.photos.forEach(release);
      S.photos = [];
      S.photoId = null;
      sampleDesk = false;
      dirty();
      draw();
      $("dialog").close();
    });
    button(b, "Load example shoot", async () => {
      if (
        S.photos.length &&
        !confirm(
          "Replace the source tray with two demo images? Your saved kits remain.",
        )
      )
        return;
      await demoDesk();
      dirty();
      $("dialog").close();
    });
  }
  async function demoDesk() {
    let ps = [];
    for (const [i, n, p] of [
      [0, "Ochre vessel.png", [0.72, 0.53]],
      [1, "Studio plant.png", [0.33, 0.46]],
    ]) {
      let a = await ready({
        id: M.id(),
        name: n,
        point: p,
        overrides: {},
        blob: await R.demo(i),
      });
      ps.push(a);
    }
    S.photos.forEach(release);
    S.photos = ps;
    S.photoId = ps[0].id;
    sampleDesk = true;
    draw();
  }
  function proofHtml(v) {
    return (
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Delivery proof</title><style>body{background:#fff;color:#202326;max-width:1100px;margin:auto;padding:24px;font:16px/1.5 Arial,sans-serif}h1{font-size:24px;overflow-wrap:anywhere}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:12px}figure{margin:0;border:1px solid #c4cacf;padding:10px;break-inside:avoid}img{width:100%;height:180px;object-fit:contain}figcaption{margin-top:8px;overflow-wrap:anywhere}@media print{body{padding:0}section{grid-template-columns:repeat(3,minmax(0,1fr))}img{height:125px}}</style><h1>' +
      M.escape(v.kit.name) +
      "</h1><p>CropHandoff delivery proof · " +
      v.outputs.length +
      " exported · " +
      v.skips.length +
      " skipped. Open a preview for the original export size.</p><section>" +
      v.outputs
        .map(
          (o) =>
            '<figure><a href="' +
            M.escape(o.file) +
            '"><img alt="' +
            M.escape(o.alt || o.output) +
            '" src="' +
            M.escape(o.file) +
            '"></a><figcaption>' +
            M.escape(o.source) +
            " / " +
            M.escape(o.output) +
            "<br>" +
            o.width +
            " × " +
            o.height +
            (o.credit ? "<br>Credit: " + M.escape(o.credit) : "") +
            "</figcaption></figure>",
        )
        .join("") +
      "</section></html>"
    );
  }
  async function delivery(onlyReviewed = false) {
    if (busy || !S.photos.length) return;
    if (S.photos.some((p) => p.noteDraft))
      throw Error(
        "Save or discard each pending note draft in Review desk before exporting.",
      );
    const batch = onlyReviewed
      ? S.photos.filter((p) => CropReview.approved(p, S.kit))
      : S.photos;
    if (!batch.length) throw Error("No photos reviewed for this kit.");
    busy = true;
    cancelJob = false;
    let b = popup("Prepare delivery");
    let status = el("p", "Encoding local images…");
    status.setAttribute("role", "status");
    let progress = el("progress", undefined, "progress");
    progress.max = batch.length * S.kit.targets.length;
    progress.value = 0;
    b.append(status, progress);
    button(b, "Cancel export", () => {
      cancelJob = true;
    });
    $("closeDialog").disabled = true;
    const entries = [],
      manifest = {
        kind: "crophandoff-delivery",
        version: 1,
        kit: copy(S.kit),
        reviewedOnly: onlyReviewed,
        outputs: [],
        skips: [],
      };
    let bytes = 0;
    try {
      for (const [i, p] of batch.entries())
        for (const [j, t] of S.kit.targets.entries()) {
          if (cancelJob) throw Error("Export cancelled. No ZIP was created.");
          let pt = effective(p, t),
            g = M.geometry(p.im.naturalWidth, p.im.naturalHeight, t, pt);
          status.textContent = p.name + " → " + t.name;
          if (g.blocked) {
            manifest.skips.push({
              source: p.name,
              output: t.name,
              reason: "Would require upscaling",
            });
          } else {
            let c = R.canvas(t.w, t.h);
            R.paint(c, p.im, t, pt);
            let blob = await R.toBlob(c, M.formats[t.format], t.quality / 100);
            c.width = c.height = 1;
            let file = M.outputPath(i, p.name, j, t);
            bytes += blob.size;
            if (bytes > T.output)
              throw Error(
                "Delivery exceeds 64 MiB; use fewer photos or smaller outputs.",
              );
            entries.push([file, blob]);
            manifest.outputs.push({
              source: p.name,
              output: t.name,
              file,
              alt: p.alt || "",
              credit: p.credit || "",
              reviewed: CropReview.approved(p, S.kit),
              bytes: blob.size,
              width: t.w,
              height: t.h,
              mime: blob.type,
              focal: pt,
              sourceCrop: [g.sx, g.sy, g.sw, g.sh],
              fit: t.fit,
            });
          }
          progress.value++;
          await new Promise((ok) => setTimeout(ok, 0));
        }
      if (cancelJob) throw Error("Export cancelled. No ZIP was created.");
      if (!entries.length)
        throw Error(
          "All outputs were skipped by the no-upscale rule. Use smaller outputs or allow upscaling.",
        );
      entries.push(
        ["manifest.json", new Blob([JSON.stringify(manifest, null, 2)])],
        ["proof.html", new Blob([proofHtml(manifest)])],
      );
      let zip = await Z.pack(entries);
      if (cancelJob) throw Error("Export cancelled. No ZIP was created.");
      download(zip, "crophandoff-" + M.filename(S.kit.name) + ".zip");
      $("dialog").close();
      say(
        manifest.outputs.length +
          " images delivered · " +
          manifest.skips.length +
          " skipped.",
      );
    } catch (e) {
      b = popup("Delivery not created");
      b.append(el("p", e.message));
    } finally {
      busy = false;
      $("closeDialog").disabled = false;
      draw();
    }
  }
  $("deskMenu").onclick = menu;
  $("closeDialog").onclick = () => $("dialog").close();
  $("dialog").oncancel = (e) => {
    if (busy) {
      e.preventDefault();
      cancelJob = true;
    }
  };
  $("add").onclick = () => $("files").click();
  $("placementSelect").onchange = () =>
    setTarget($("placementSelect").value, false);
  $("prevPhoto").onclick = () => stepPhoto(-1);
  $("nextPhoto").onclick = () => stepPhoto(1);
  $("sourceView").onclick = () => {
    canvasMode = "source";
    updateStage();
  };
  $("outputView").onclick = () => {
    canvasMode = "frame";
    updateStage();
  };
  $("files").onchange = safe((e) => addFiles(Array.from(e.target.files)));
  $("editKit").onclick = () => editKit();
  $("switchKit").onclick = chooser;
  $("export").onclick = safe(() => delivery(false));
  $("reviewDesk").onclick = reviewDesk;
  $("scope").onchange = () => {
    S.scope = $("scope").value;
    updateStage();
  };
  for (let k of ["fx", "fy"]) {
    $(k).oninput = () =>
      setPoint([Number($("fx").value) / 100, Number($("fy").value) / 100]);
  }
  $("imBox").onclick = (e) => {
    let r = $("imBox").getBoundingClientRect();
    setPoint([
      Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    ]);
  };
  $("reset").onclick = () => {
    if (!photo()) return;
    if (S.scope === "one") {
      delete photo().overrides[target().id];
      draw();
      dirty();
    } else setPoint([0.5, 0.5]);
  };
  $("remove").onclick = () => {
    let p = photo();
    if (!p || !confirm("Remove " + p.name + " from this desk?")) return;
    S.photos = S.photos.filter((x) => x !== p);
    release(p);
    S.photoId = S.photos[0]?.id;
    dirty();
    draw();
  };
  for (const evt of ["dragover", "drop"])
    document.addEventListener(evt, (e) => {
      if (![...e.dataTransfer.types].includes("Files")) return;
      e.preventDefault();
      if (editable() && evt === "drop" && !$("dialog").open)
        addFiles(Array.from(e.dataTransfer.files)).catch(fail);
    });
  $("restoreInput").onchange = safe(async (e) => {
    let f = e.target.files[0];
    if (!editable() || !f) return;
    if (f.size > 69 * 1024 * 1024) throw Error("Backup file too large.");
    let v;
    try {
      v = JSON.parse(await f.text());
    } catch {
      throw Error("Invalid JSON file.");
    }
    if (v?.kind === "crophandoff-kit" && v.version === 1) {
      let k = M.kit(v.kit);
      if (!confirm("Apply the imported output kit to this desk?")) return;
      useKit(k);
      return;
    }
    if (
      !confirm(
        "Replace this entire desk with the backup? Existing photos and saved kits on this desk will be replaced.",
      )
    )
      return;
    await restore(v, true);
    dirty();
    $("dialog").close();
    say("Desk restored.");
  });
  async function boot() {
    if (bootInFlight || (mode !== "loading" && mode !== "read-error")) return;
    bootInFlight = true;
    storageState("loading", "Opening desk…");
    try {
      const loaded = await CropDB.load();
      // Only a completed transaction with no key means first launch.
      diskVersion = loaded.version;
      if (loaded.version.present) {
        await restore(loaded.data);
        storageState("ready", "Restored from this device");
      } else {
        await demoDesk();
        storageState("ready", "Saving on this device…");
        dirty();
        await flush();
      }
    } catch (e) {
      // Do not initialize, write, or clear the store on any read/restore failure.
      diskVersion = null;
      draw();
      storageState(
        "read-error",
        "Could not open saved local desk (" +
          (e?.name || "storage error") +
          ")",
      );
    } finally {
      bootInFlight = false;
    }
  }
  boot();
})();
