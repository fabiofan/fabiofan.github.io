// The exhibition mixes a fixed three-scale grain with a soft optical dissolve.
// Use its exposure curve as an alpha filter so the actual tool UI stays live.
(() => {
  'use strict';

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const svgNS = 'http://www.w3.org/2000/svg';
  const size = 128;
  const tile = new Uint8Array(size * size * 4);
  let seed = 127081;
  for (let i = 0; i < tile.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    tile[i] = seed >>> 24;
  }

  function sample(x, y, channel) {
    const col = Math.floor(x), row = Math.floor(y);
    const col0 = col & 127, col1 = (col + 1) & 127;
    const row0 = (row & 127) * size, row1 = ((row + 1) & 127) * size;
    const dx = x - col, dy = y - row;
    const a = tile[(row0 + col0) * 4 + channel] * (1 - dx) + tile[(row0 + col1) * 4 + channel] * dx;
    const b = tile[(row1 + col0) * 4 + channel] * (1 - dx) + tile[(row1 + col1) * 4 + channel] * dx;
    return (a * (1 - dy) + b * dy) / 255;
  }

  function smooth(value) {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  }

  function svgNode(name, attributes, parent) {
    const node = document.createElementNS(svgNS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  }

  // Keep offscreen assets small. Grain is in CSS pixels, independent of DPR.
  const svg = svgNode('svg', {width:0, height:0, 'aria-hidden':'true', focusable:'false'}, document.body);
  svg.style.cssText = 'position:absolute;pointer-events:none;overflow:hidden';
  const defs = svgNode('defs', {}, svg);
  const filter = svgNode('filter', {id:'vibe-case-dissolve', x:0, y:0, width:1, height:1,
    filterUnits:'objectBoundingBox', primitiveUnits:'objectBoundingBox', 'color-interpolation-filters':'sRGB'}, defs);
  const field = svgNode('feImage', {x:0, y:0, width:1, height:1, preserveAspectRatio:'none'}, filter);
  const transfer = svgNode('feComponentTransfer', {result:'exposure'}, filter);
  const exposure = svgNode('feFuncA', {type:'table', tableValues:'0 0'}, transfer);
  svgNode('feComposite', {in:'SourceGraphic', in2:'exposure', operator:'in'}, filter);

  let textureReady = false;
  let bakedShape = '';

  function prepareTexture() {
    if (reduced.matches) return;
    const w = innerWidth, h = innerHeight;
    const scale = Math.min(.72, 640 / Math.max(w, h));
    const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
    const shape = width + 'x' + height;
    if (bakedShape === shape) return;
    bakedShape = shape;
    const surface = document.createElement('canvas');
    surface.width = width;
    surface.height = height;
    const ctx = surface.getContext('2d');
    if (!ctx) return;
    const image = ctx.createImageData(width, height);
    const radius = Math.max(35, Math.min(100, Math.min(w, h) * .095));
    for (let y = 0; y < height; y++) {
      const v = (y + .5) / height, py = v * h;
      for (let x = 0; x < width; x++) {
        const u = (x + .5) / width, px = u * w;
        const cloud = sample(px / radius + size * .27 - .5, py / radius + size * .61 - .5, 0);
        const edge = sample(px / 12 + size * .37 - .5, py / 12 + size * .13 - .5, 1);
        const grain = sample(px / 1.65 - .5, py / 1.65 - .5, 2);
        const density = cloud * .53 + edge * .23 + grain * .24;
        const threshold = ((density * .71 + u * .23 + (1 - v) * .06) - .5) * 1.5 + .5;
        image.data[(y * width + x) * 4 + 3] = Math.round(255 * Math.max(.23, Math.min(.77, threshold)));
      }
    }
    ctx.putImageData(image, 0, 0);
    const url = surface.toDataURL('image/png');
    const preload = new Image();
    preload.onload = () => {
      if (bakedShape !== shape) return;
      field.setAttribute('href', url);
      textureReady = true;
    };
    preload.src = url;
  }

  function warm() {
    if ('requestIdleCallback' in window) requestIdleCallback(prepareTexture, {timeout:400});
    else setTimeout(prepareTexture, 0);
  }
  warm();
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(warm, 150);
  });

  // One short lookup table per exposure. The texture and type never move.
  const steps = 120;
  const curves = Array.from({length:steps + 1}, (_, i) => {
    const t = i / steps, base = smooth(t);
    return Array.from({length:33}, (_, j) => {
      const change = smooth((t - j / 32 + .23) / .46);
      return (.53 * change + .47 * base).toFixed(4);
    }).join(' ');
  });

  let endActive;
  function play(outgoing, incoming, direction) {
    endActive?.();
    if (reduced.matches || document.hidden || outgoing === incoming) return Promise.resolve();

    const forward = direction > 0;
    // Composite the same scene over the same background when travelling back.
    const upper = forward ? incoming : outgoing;
    const lower = forward ? outgoing : incoming;
    const text = [upper, lower].some(scene => scene.dataset.scene === 'top');
    const duration = text ? 290 : 1550;
    const grain = !text && textureReady && CSS.supports('filter', 'url("#vibe-case-dissolve")');
    const old = {upperZ:upper.style.zIndex, lowerZ:lower.style.zIndex, opacity:upper.style.opacity, filter:upper.style.filter};
    upper.style.zIndex = '2';
    lower.style.zIndex = '1';
    if (grain) upper.style.filter = 'url("#vibe-case-dissolve")';

    let frame = 0;
    function draw(t) {
      const p = forward ? t : 1 - t;
      if (grain) exposure.setAttribute('tableValues', curves[Math.round(p * steps)]);
      else upper.style.opacity = smooth(p);
    }
    return new Promise(resolve => {
      function finish() {
        cancelAnimationFrame(frame);
        document.removeEventListener('visibilitychange', visibility);
        reduced.removeEventListener('change', motionChange);
        window.removeEventListener('pagehide', finish);
        upper.style.zIndex = old.upperZ;
        lower.style.zIndex = old.lowerZ;
        upper.style.opacity = old.opacity;
        upper.style.filter = old.filter;
        endActive = undefined;
        resolve();
      }
      function visibility() { if (document.hidden) finish(); }
      function motionChange() { if (reduced.matches) finish(); }
      endActive = finish;
      draw(0);
      document.addEventListener('visibilitychange', visibility);
      reduced.addEventListener('change', motionChange);
      window.addEventListener('pagehide', finish);
      const start = performance.now();
      function render(now) {
        const t = Math.min(1, Math.max(0, (now - start) / duration));
        draw(t);
        if (t === 1) finish();
        else frame = requestAnimationFrame(render);
      }
      frame = requestAnimationFrame(render);
    });
  }

  window.vibeTransition = {play};
})();
