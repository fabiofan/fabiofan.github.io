// Travel is in pixels of the original 1246 × 692 lockup. The horizontal
// brow and leftward smile proportions come from the Seedance reference pose.
const features = [
  { rect: [549, 267, 60, 43], horizontal: 17, vertical: 12, turn: -.075, stretch: -.014 },
  { rect: [654, 267, 60, 43], horizontal: 17, vertical: 12, turn: -.075, stretch: -.074 },
  { rect: [564, 309, 40, 54], horizontal: 17, vertical: 13, turn: .055, outerSide: -1 },
  { rect: [664, 309, 39, 54], horizontal: 17, vertical: 13, turn: .055, outerSide: 1 },
  { rect: [606, 341, 54, 36], horizontal: 11, vertical: 8, turn: .02 }
];

const cheeks = [
  { rect: [458, 316, 107, 110], side: -1 },
  { rect: [704, 312, 108, 114], side: 1 }
];
const mouth = [645, 375, 60, 46];
const smilePadding = 12;

// Keep the original ink on both tips. Lifting each tip around a lower middle
// changes the curve itself as the face turns right.
function makeSmileStamp() {
  const [, , width, height] = mouth;
  const stamp = document.createElement('canvas');
  stamp.width = width;
  stamp.height = height + 2 * smilePadding;
  const ink = stamp.getContext('2d');
  const lift = Array.from({length: width}, (_, column) => {
    // Keep each rounded tip intact while bending the middle of the original stroke.
    const u = Math.min(1, Math.max(0, (column - 20) / 26));
    const t = u * u * (3 - 2 * u);
    return -6 - 1.5 * t + 5 * Math.sin(Math.PI * u) ** 2;
  });
  return (source, amount) => {
    ink.clearRect(0, 0, stamp.width, stamp.height);
    for (let col = 0; col < width; col++) {
      ink.drawImage(source, mouth[0] + col, mouth[1], 1, height,
        col, smilePadding + lift[col] * amount, 1, height);
    }
    return stamp;
  };
}

export function mountDookaGaze(link) {
  if (!link) return;
  const art = link.querySelector('.dooka-art');
  if (!art) return;
  const original = art.querySelector('img');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  canvas.width = 1246;
  canvas.height = 692;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  art.append(canvas);
  const smileStamp = makeSmileStamp();

  let x = 0, y = 0;
  let paintFrame = 0, returnFrame = 0;
  function paint() {
    paintFrame = 0;
    if (!original.complete || !original.naturalWidth) return;
    // Cover the neutral artwork and the full travel of the isolated features.
    ctx.fillStyle = '#141414';
    ctx.fillRect(422, 243, 423, 202);
    const strength = Math.min(1, Math.hypot(x, y));
    ctx.globalCompositeOperation = 'lighten';
    for (const {rect, side} of cheeks) {
      const [left, top, width, height] = rect;
      const toward = Math.max(0, side * x);
      const dx = 11 * x + side * 14 * toward;
      ctx.save();
      ctx.translate(left + width / 2 + dx, top + height / 2 + 6 * y - 5 * toward);
      ctx.rotate(.055 * x);
      ctx.scale(1 + .045 * toward, 1 - .075 * toward);
      ctx.drawImage(original, ...rect, -width / 2, -height / 2, width, height);
      ctx.restore();
    }
    for (const f of features) {
      const [left, top, width, height] = f.rect;
      let reach = f.horizontal;
      if (f.outerSide * x > 0) reach = 5.5 - 3.5 * Math.max(0, y);
      ctx.save();
      const stretch = strength * (f.stretch || 0);
      ctx.translate(left + width / 2 + x * reach, top + height / 2 + y * f.vertical);
      ctx.rotate(x * f.turn);
      if (stretch) ctx.scale(1 + stretch, 1);
      ctx.drawImage(original, left, top, width, height,
        -width / 2, -height / 2, width, height);
      ctx.restore();
    }
    const [left, top, width, height] = mouth;
    const right = Math.max(0, x);
    const stretch = .24 * strength + .16 * right;
    const anchorShift = .49 * width * stretch * (1 - right);
    ctx.save();
    ctx.translate(left + width / 2 + 9 * x + 6 * right - anchorShift,
      top + height / 2 + 9 * y - 3 * right);
    ctx.rotate(.10 * x - .14 * right);
    ctx.scale(1 + stretch, 1);
    if (right > 0) {
      ctx.drawImage(smileStamp(original, right), -width / 2, -height / 2 - smilePadding);
    } else {
      ctx.drawImage(original, ...mouth, -width / 2, -height / 2, width, height);
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    link.dataset.gazing = '';
  }
  function reset() {
    cancelAnimationFrame(paintFrame);
    cancelAnimationFrame(returnFrame);
    paintFrame = returnFrame = x = y = 0;
    delete link.dataset.gazing;
  }
  function aim(e) {
    if (e.pointerType === 'touch' || reduced.matches) return;
    cancelAnimationFrame(returnFrame);
    const image = original.getBoundingClientRect();
    const band = link.getBoundingClientRect();
    const faceX = image.x + image.width * 635 / 1246;
    const faceY = image.y + image.height * 344 / 692;
    const dx = e.clientX - faceX, dy = e.clientY - faceY;
    const side = dx < 0 ? faceX - band.left : band.right - faceX;
    const edge = dy < 0 ? faceY - band.top : band.bottom - faceY;
    // Weight movement near the face, with continuous travel through the outer band.
    x = .78 * Math.tanh(dx / Math.max(1, image.width * .085)) + .22 * dx / Math.max(1, side);
    y = .78 * Math.tanh(dy / Math.max(1, image.height * .11)) + .22 * dy / Math.max(1, edge);
    x = Math.min(1, Math.max(-1, x));
    y = Math.min(1, Math.max(-1, y));
    if (!paintFrame) paintFrame = requestAnimationFrame(paint);
  }
  function release() {
    if (reduced.matches || !link.hasAttribute('data-gazing')) { reset(); return; }
    const startX = x, startY = y, start = performance.now();
    cancelAnimationFrame(paintFrame);
    paintFrame = 0;
    function settle(time) {
      const remaining = Math.max(0, 1 - (time - start) / 150);
      if (!remaining) { reset(); return; }
      x = startX * remaining * remaining;
      y = startY * remaining * remaining;
      paint();
      returnFrame = requestAnimationFrame(settle);
    }
    returnFrame = requestAnimationFrame(settle);
  }
  link.addEventListener('pointerenter', aim);
  link.addEventListener('pointermove', aim);
  link.addEventListener('pointerleave', release);
  link.addEventListener('pointercancel', reset);
  original.addEventListener('load', () => { if ((x || y) && !reduced.matches) paint(); });
  reduced.addEventListener('change', reset);
  window.addEventListener('pagehide', reset);
}
