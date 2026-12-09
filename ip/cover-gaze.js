/* The atlas contains the room and the character's head in the cover's artwork coordinates. */
window.PeepholeGaze = (() => {
  'use strict';

  const artwork = {
    region: [1014, 407, 166, 153],
    pivot: [82.72, 130.7],
    eyes: [[62.85, 90.58], [94.96, 93.61]]
  };
  const clamp = value => Math.max(-1, Math.min(1, value));

  function mount(optics) {
    const canvas = document.createElement('canvas');
    canvas.className = 'cover-gaze';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.hidden = true;
    const [left, top, width, height] = artwork.region;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    optics.insertBefore(canvas, optics.querySelector('.ip-lens'));

    const target = {x: 0, y: 0};
    const head = {x: 0, y: 0};
    const eyes = {x: 0, y: 0};
    let canTrack = false, canDraw = false, disposed = false;
    let frame = 0, lastTime = 0, returnStart = 0;
    let sceneView, coverPixels, headPixels, cleanup, output;
    let lastPointer;
    function schedule() {
      if (!frame && !disposed && canDraw && output) {
        lastTime = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }
    function pointer(event) {
      if (!canTrack || (event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return;
      lastPointer = {x: event.clientX, y: event.clientY};
      aim();
    }
    function aim() {
      if (!sceneView || !lastPointer) return;
      const {x, y, width: span, height: rise, scale, originX, originY} = sceneView;
      const eyeX = (artwork.eyes[0][0] + artwork.eyes[1][0]) / 2;
      const eyeY = (artwork.eyes[0][1] + artwork.eyes[1][1]) / 2;
      target.x = clamp((lastPointer.x - (originX + x + eyeX * scale)) / Math.max(124, span * .34));
      target.y = clamp((lastPointer.y - (originY + y + eyeY * scale)) / Math.max(105, rise * .31));
      schedule();
    }
    function clearPointer() {
      lastPointer = null;
      target.x = target.y = 0;
      schedule();
    }
    function pointerOut(event) {
      if (!event.relatedTarget) clearPointer();
    }
    function documentVisibility() {
      if (document.hidden) clearPointer();
    }

    function readAtlas(image) {
      if (disposed || image.naturalWidth !== width * 2 || image.naturalHeight !== height) return;
      const sheet = document.createElement('canvas');
      sheet.width = width * 2;
      sheet.height = height;
      const source = sheet.getContext('2d', {willReadFrequently: true});
      if (!source) return;
      source.drawImage(image, 0, 0);
      coverPixels = source.getImageData(0, 0, width, height).data;
      const rgba = source.getImageData(width, 0, width, height).data;
      headPixels = new Float32Array(rgba.length);
      cleanup = new Float32Array(width * height);
      // Interpolate premultiplied pixels so the silhouette keeps its fine edge.
      for (let i = 0; i < rgba.length; i += 4) {
        const alpha = rgba[i + 3] / 255;
        headPixels[i] = rgba[i] * alpha;
        headPixels[i + 1] = rgba[i + 1] * alpha;
        headPixels[i + 2] = rgba[i + 2] * alpha;
        headPixels[i + 3] = alpha;
      }
      // Cover the old silhouette only where moving the head uncovers the room.
      for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
        let alpha = 0;
        for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
          alpha = Math.max(alpha, rgba[((y + oy) * width + x + ox) * 4 + 3]);
        }
        cleanup[y * width + x] = Math.min(1, alpha / 210);
      }
      output = ctx.createImageData(width, height);
      schedule();
    }

    function draw() {
      const pixels = output.data;
      const [px, py] = artwork.pivot;
      const [leftEye, rightEye] = artwork.eyes;
      const faceX = (leftEye[0] + rightEye[0]) / 2;
      const faceY = (leftEye[1] + rightEye[1]) / 2;
      const turn = head.x * .062;
      const cosine = Math.cos(turn), sine = Math.sin(turn);
      const pupilX = eyes.x * 4.0, pupilY = eyes.y * 3.0;
      for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
        const index = row * width + col;
        const at = index * 4;
        const dx = col - px, dy = row - py;
        let u = px + dx * cosine + dy * sine;
        let v = py - dx * sine + dy * cosine;
        const faceU = (u - faceX) / 63, faceV = (v - faceY) / 47;
        const cheek = Math.max(0, 1 - faceU * faceU - faceV * faceV);
        const headHeight = Math.max(0, Math.min(1, (py - v) / 90));
        // The back of the hat pivots near the shoulders. The face slides a little
        // farther across the curve of the glass than the outline of the hat.
        u -= head.x * (3.7 * cheek + 1.0 * faceU * cheek);
        v -= head.y * (3.1 * cheek + 3.2 * headHeight);
        const left = ((u - leftEye[0]) / 16) ** 2 + ((v - leftEye[1]) / 20) ** 2;
        const right = ((u - rightEye[0]) / 15) ** 2 + ((v - rightEye[1]) / 19) ** 2;
        const eyeArea = Math.max(0, 1 - Math.min(left, right));
        const influence = eyeArea * eyeArea * (3 - 2 * eyeArea);
        u -= pupilX * influence;
        v -= pupilY * influence;
        const ix = Math.max(0, Math.min(width - 2, Math.floor(u)));
        const iy = Math.max(0, Math.min(height - 2, Math.floor(v)));
        const fx = Math.max(0, Math.min(1, u - ix));
        const fy = Math.max(0, Math.min(1, v - iy));
        const a = (iy * width + ix) * 4, b = a + width * 4;
        const aa = (1 - fx) * (1 - fy), ab = fx * (1 - fy);
        const ba = (1 - fx) * fy, bb = fx * fy;
        const valid = u >= 0 && v >= 0 && u < width - 1 && v < height - 1 ? 1 : 0;
        const headAlpha = valid * (headPixels[a + 3] * aa + headPixels[a + 7] * ab +
          headPixels[b + 3] * ba + headPixels[b + 7] * bb);
        const roomAlpha = (1 - headAlpha) * cleanup[index];
        const alpha = headAlpha + roomAlpha;
        pixels[at + 3] = alpha * 255;
        if (alpha <= 0.002) continue;
        for (let channel = 0; channel < 3; channel++) {
          const color = valid * (headPixels[a + channel] * aa + headPixels[a + 4 + channel] * ab +
            headPixels[b + channel] * ba + headPixels[b + 4 + channel] * bb);
          pixels[at + channel] = (color + coverPixels[at + channel] * roomAlpha) / alpha;
        }
      }
      ctx.putImageData(output, 0, 0);
    }

    function applyStep(point, delay, elapsed) {
      const response = 1 - Math.exp(-elapsed / delay);
      point.x += (target.x - point.x) * response;
      point.y += (target.y - point.y) * response;
    }
    function magnitude(point) { return Math.max(Math.abs(point.x), Math.abs(point.y)); }
    function distance(point) { return Math.max(Math.abs(point.x - target.x), Math.abs(point.y - target.y)); }
    function tick(now) {
      frame = 0;
      if (!canDraw || disposed || document.hidden || !output) return;
      const elapsed = Math.min(40, Math.max(1, now - lastTime));
      lastTime = now;
      const returning = returnStart > 0;
      applyStep(head, returning ? 24 : 110, elapsed);
      applyStep(eyes, returning ? 20 : 52, elapsed);
      if (returning && now - returnStart >= 104) {
        head.x = head.y = eyes.x = eyes.y = 0;
        returnStart = 0;
      }
      canvas.hidden = Math.max(magnitude(head), magnitude(eyes)) < .006;
      if (!canvas.hidden) draw();
      if (returnStart || Math.max(distance(head), distance(eyes)) > .003) {
        frame = requestAnimationFrame(tick);
      }
    }
    window.addEventListener('pointermove', pointer, {capture: true, passive: true});
    window.addEventListener('pointerout', pointerOut, {capture: true, passive: true});
    window.addEventListener('blur', clearPointer);
    document.addEventListener('visibilitychange', documentVisibility);

    const image = new Image();
    image.src = '/ip/cover-gaze-atlas.png?v=b44b585754';
    image.decode().then(() => readAtlas(image)).catch(() => {});

    return {
      place(view) {
        const x = view.x + (left - view.centerX) * view.scale;
        const y = view.y + (top - view.centerY) * view.scale;
        if (sceneView && x === sceneView.x && y === sceneView.y && view.scale === sceneView.scale &&
            view.originX === sceneView.originX && view.originY === sceneView.originY &&
            view.width === sceneView.width && view.height === sceneView.height) return;
        sceneView = {...view, x, y};
        canvas.style.transform = `translate3d(${x}px,${y}px,0) scale(${view.scale})`;
        if (canTrack && lastPointer) aim();
      },
      setState(drawable, interactive) {
        if (canTrack && !interactive) clearPointer();
        canTrack = interactive;
        canDraw = drawable;
        if (!drawable) {
          cancelAnimationFrame(frame); frame = 0;
          head.x = head.y = eyes.x = eyes.y = 0;
          returnStart = 0;
          canvas.hidden = true;
        }
      },
      settle() {
        const wasLooking = !canvas.hidden;
        canTrack = false;
        clearPointer();
        if (!wasLooking) return 0;
        returnStart = performance.now();
        return .115;
      },
      destroy() {
        disposed = true;
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', pointer, true);
        window.removeEventListener('pointerout', pointerOut, true);
        window.removeEventListener('blur', clearPointer);
        document.removeEventListener('visibilitychange', documentVisibility);
        canvas.remove();
      }
    };
  }
  return {mount};
})();
