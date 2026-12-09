// The emboss follows the alpha edge of the approved crest, including its lettering.
function prepareFoil(canvas, image, width, height) {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context) return null;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  const frame = context.getImageData(0, 0, width, height);
  const ink = frame.data;
  const count = width * height;
  const indices = new Uint32Array(count);
  const facetX = new Float32Array(count);
  const facetY = new Float32Array(count);
  const shade = new Float32Array(count);
  let used = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!ink[i + 3]) continue;
      const left = Math.max(0, x - 1), right = Math.min(width - 1, x + 1);
      const top = Math.max(0, y - 1), bottom = Math.min(height - 1, y + 1);
      const dx = (ink[(y * width + left) * 4 + 3] - ink[(y * width + right) * 4 + 3]) / 255;
      const dy = (ink[(top * width + x) * 4 + 3] - ink[(bottom * width + x) * 4 + 3]) / 255;
      indices[used] = i;
      facetX[used] = x / width + .105 * dx;
      facetY[used] = y / height + .115 * dy;
      shade[used] = (ink[i] - 182) * .52 + 3 * Math.sin(1.7*y + .09*x);
      used++;
    }
  }

  return function render(lightX, lightY) {
    const tilt = .34 - .38 * lightY;
    const centerX = .5 + .49 * lightX;
    const centerY = .5 + .40 * lightY;
    for (let k = 0; k < used; k++) {
      const x = facetX[k] - centerX;
      const y = facetY[k] - centerY;
      const d = x + tilt*y;
      // Broad satin reflection, a narrower softbox edge, and a bronze falloff.
      const satin = 1 / (1 + 20*d*d + 3.5*y*y);
      const edge = 1 / (1 + 410*(d-.055)*(d-.055) + 5*y*y);
      const value = shade[k];
      const i = indices[k];
      ink[i]   = 121 + 112*satin + 43*edge + value;
      ink[i+1] =  86 + 107*satin + 52*edge + value;
      ink[i+2] =  56 +  82*satin + 68*edge + value;
    }
    context.putImageData(frame, 0, 0);
  };
}

export async function mountVasariLight(chapter) {
  const link = chapter.querySelector('#work-vasari');
  const seal = link.querySelector('.vasari-seal');
  const canvas = seal.querySelector('canvas');
  const image = seal.querySelector('img');
  await image.decode();
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  let render, frame = 0, lastTime = 0, active = false;
  let x = 0, y = 0, targetX = 0, targetY = 0;

  function draw(time) {
    frame = 0;
    if (!active) return;
    const mix = 1 - Math.exp(-Math.min(50, time - lastTime) / 55);
    lastTime = time;
    x += (targetX - x) * mix;
    y += (targetY - y) * mix;
    render(x, y);
    if (Math.abs(targetX - x) + Math.abs(targetY - y) > .003) frame = requestAnimationFrame(draw);
  }
  function position(event) {
    if (quiet.matches || event.pointerType === 'touch') return;
    const rect = seal.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * ratio));
    const h = Math.max(1, Math.round(rect.height * ratio));
    if (!render || canvas.width !== w || canvas.height !== h) {
      render = prepareFoil(canvas, image, w, h);
      if (!render) return;
    }
    const dx = event.clientX - rect.left - rect.width * .5;
    targetX = .75 * Math.tanh(dx / (.54 * rect.width)) + .25 * Math.tanh(dx / (.30 * link.clientWidth));
    targetY = Math.tanh((event.clientY - rect.top - rect.height * .5) / (.46 * rect.height));
    if (!active) {
      x = targetX; y = targetY;
      lastTime = performance.now();
      active = true;
      link.classList.add('is-lit');
    }
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function release() {
    active = false;
    cancelAnimationFrame(frame);
    frame = 0;
    link.classList.remove('is-lit');
  }
  link.addEventListener('pointerenter', position);
  link.addEventListener('pointermove', position, {passive: true});
  link.addEventListener('pointerleave', release);
  link.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);
  window.addEventListener('pagehide', release);
  quiet.addEventListener('change', release);
}
