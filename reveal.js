// The canvas stays black while shaders compile. Call show() once it has really painted.
window.whenPainted = function (canvas, show, maxMs) {
  const t = document.createElement('canvas'); t.width = t.height = 24;
  const g = t.getContext('2d', { willReadFrequently: true });
  const end = performance.now() + (maxMs || 15000);
  (function tick() {
    g.clearRect(0, 0, 24, 24);
    try { g.drawImage(canvas, 0, 0, 24, 24); } catch (e) {}
    const d = g.getImageData(0, 0, 24, 24).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] + d[i + 1] + d[i + 2] > 24) lit++;
    if (lit > 190 || performance.now() > end) return show();
    requestAnimationFrame(tick);
  })();
};
