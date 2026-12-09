(() => {
  'use strict';

  const tile = 176;
  const diameter = 94;
  const frames = 64;
  const atlasURL = new URL('assets/morandi/pigment-grain.png', document.currentScript.src);
  let image, decoded;
  function loadGrain() {
    if (!decoded) {
      image = new Image();
      image.src = atlasURL.href;
      decoded = image.decode().then(() => true, () => false);
    }
    return decoded;
  }

  // A sheet of alpha masks keeps the diffusion granular on devices without WebGL.
  // Tint the forty tiles together before placing them on the page.
  window.createMorandiPigment2D = function (canvas) {
    const output = canvas.getContext('2d');
    const colors = window.createMorandiPigment.colors;
    if (!output || !colors) return null;
    const scratch = document.createElement('canvas');
    const mat = document.createElement('canvas');
    const tileSize = 144;
    scratch.width = mat.width = 8 * tileSize;
    scratch.height = mat.height = 5 * tileSize;
    const masks = scratch.getContext('2d');
    const tint = mat.getContext('2d');
    const cells = colors.map((color, i) => {
      const left = (i % 8) * tileSize;
      const top = Math.floor(i / 8) * tileSize;
      tint.fillStyle = color;
      tint.fillRect(left, top, tileSize, tileSize);
      return {left, top, x:0, y:0, delay:0, duration:.69 + .035 * ((i * .413) % 1), frame:0};
    });
    let cssWidth, cssHeight, span, enabled = false, disposed = false;
    const ready = loadGrain().then(ok => (enabled = ok && !disposed));

    function layout(width, height, columns) {
      if (disposed || !width || !height || !columns) return;
      cssWidth = width * 1.12;
      cssHeight = height * 1.24;
      const density = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1300000 / (cssWidth * cssHeight)));
      canvas.width = Math.round(cssWidth * density);
      canvas.height = Math.round(cssHeight * density);
      output.setTransform(canvas.width / cssWidth, 0, 0, canvas.height / cssHeight, 0, 0);
      const rows = cells.length / columns;
      span = (width / columns) * .84 * tile / diameter;
      cells.forEach((cell, i) => {
        const col = ((i % columns) + .5) / columns;
        const row = (Math.floor(i / columns) + .5) / rows;
        cell.x = (.06 + col) * width - span / 2;
        cell.y = (.12 + row) * height - span / 2;
        cell.delay = .008 + .19 * col + .065 * (1 - row) + .037 * ((i * .618) % 1);
      });
    }

    function draw(progress) {
      if (!enabled || !cssWidth || disposed) return false;
      output.clearRect(0, 0, cssWidth, cssHeight);
      if (progress >= 1) return true;
      masks.clearRect(0, 0, scratch.width, scratch.height);
      for (const cell of cells) {
        const age = Math.max(0, Math.min(1, (progress - cell.delay) / cell.duration));
        const k = Math.round(age * (frames - 1));
        cell.frame = k;
        if (k === frames - 1) continue;
        masks.drawImage(image, (k % 8) * tile, Math.floor(k / 8) * tile, tile, tile,
          cell.left, cell.top, tileSize, tileSize);
      }
      masks.globalCompositeOperation = 'source-in';
      masks.drawImage(mat, 0, 0);
      masks.globalCompositeOperation = 'source-over';
      for (const cell of cells) {
        if (cell.frame < frames - 1) output.drawImage(scratch, cell.left, cell.top, tileSize, tileSize,
          cell.x, cell.y, span, span);
      }
      return true;
    }

    function dispose() {
      disposed = true;
      scratch.width = mat.width = 0;
      canvas.width = 0;
    }
    return {ready, layout, draw, dispose};
  };
})();
