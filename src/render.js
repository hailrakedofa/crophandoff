(function (root) {
  "use strict";
  const M = CropModel;
  function canvas(w, h) {
    let c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  function toBlob(c, type, quality) {
    return new Promise((ok, no) =>
      c.toBlob(
        (b) =>
          b && b.type === type
            ? ok(b)
            : no(
                Error(
                  "This browser cannot export " +
                    type +
                    ". Change the output format.",
                ),
              ),
        type,
        quality,
      ),
    );
  }
  function load(blob) {
    return new Promise((ok, no) => {
      let u = URL.createObjectURL(blob),
        im = new Image();
      im.onload = () => {
        URL.revokeObjectURL(u);
        ok(im);
      };
      im.onerror = () => {
        URL.revokeObjectURL(u);
        no(Error("Could not decode a source image."));
      };
      im.src = u;
    });
  }
  function paint(c, im, t, p) {
    const f = M.geometry(im.naturalWidth, im.naturalHeight, t, p),
      ctx = c.getContext("2d"),
      x = c.width / t.w,
      y = c.height / t.h;
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      im,
      f.sx,
      f.sy,
      f.sw,
      f.sh,
      f.dx * x,
      f.dy * y,
      f.dw * x,
      f.dh * y,
    );
    return f;
  }
  function demo(n) {
    const c = canvas(n ? 1200 : 1600, n ? 1300 : 1000),
      g = c.getContext("2d"),
      W = c.width,
      H = c.height;
    let gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, n ? "#e3d7c1" : "#dfad87");
    gr.addColorStop(1, n ? "#708f80" : "#ae6653");
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    const plane = n ? "#618476" : "#e0ad85";
    g.fillStyle = plane;
    g.beginPath();
    g.moveTo(0, H * 0.72);
    g.lineTo(W, H * 0.56);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.fill();
    g.save();
    g.translate(W * (n ? 0.33 : 0.72), H * 0.7);
    g.scale(n ? 1 : 1.08, 1.1);
    g.fillStyle = "#1a261f40";
    g.beginPath();
    g.ellipse(25, 55, 205, 31, -0.04, 0, Math.PI * 2);
    g.fill();
    if (n) {
      g.fillStyle = "#2a453c";
      g.fillRect(-88, -180, 176, 220);
      g.beginPath();
      g.ellipse(0, -180, 88, 19, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#8baf99";
      g.beginPath();
      g.ellipse(-6, -181, 73, 12, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#374c39";
      g.lineWidth = 5;
      for (let a = 0; a < 8; a++) {
        let dx = (a - 3) * 26,
          dy = -330 - Math.abs(Math.sin(a)) * 140;
        g.beginPath();
        g.moveTo(0, -178);
        g.quadraticCurveTo(dx * 0.2, dy + 10, dx, dy);
        g.stroke();
        g.fillStyle = a % 2 ? "#496d55" : "#294f3c";
        g.beginPath();
        g.ellipse(dx, dy, 17, 48, (a - 4) * 0.26, 0, 7);
        g.fill();
      }
    } else {
      let v = g.createLinearGradient(-138, 0, 140, 0);
      v.addColorStop(0, "#945542");
      v.addColorStop(0.35, "#df9366");
      v.addColorStop(0.61, "#e8ae80");
      v.addColorStop(1, "#ad6548");
      g.fillStyle = v;
      g.beginPath();
      g.moveTo(-47, -301);
      g.lineTo(-47, -234);
      g.bezierCurveTo(-65, -174, -171, -143, -137, -28);
      g.bezierCurveTo(-118, 45, -65, 56, 0, 56);
      g.bezierCurveTo(111, 60, 156, 26, 145, -67);
      g.bezierCurveTo(133, -155, 61, -177, 49, -232);
      g.lineTo(49, -301);
      g.closePath();
      g.fill();
      g.fillStyle = "#99573d";
      g.beginPath();
      g.ellipse(0, -302, 51, 12, 0, 0, 7);
      g.fill();
      g.fillStyle = "#48352a";
      g.beginPath();
      g.ellipse(0, -302, 36, 6, 0, 0, 7);
      g.fill();
    }
    g.restore();
    return toBlob(c, "image/png", 1);
  }
  root.CropRender = { canvas, toBlob, load, paint, demo };
})(globalThis);
