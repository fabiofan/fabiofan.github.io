(() => {
  'use strict';

  const runs = window.galleryTypesetRuns;
  if (!runs) return;
  const source = new URL('assets/type/', document.currentScript.src);
  const svgNS = 'http://www.w3.org/2000/svg';
  const images = new Map();
  const defs = document.createElementNS(svgNS, 'defs');
  const library = document.createElementNS(svgNS, 'svg');
  library.classList.add('print-library');
  library.setAttribute('aria-hidden', 'true');
  library.append(defs);
  document.body.prepend(library);

  // A same-document SVG mask tints the exported print with its surrounding
  // ink or paper-light colour. Relative image URLs also work in a local file.
  function printImage(file) {
    if (images.has(file)) return images.get(file);
    const url = new URL(file, source).href;
    const id = 'gallery-print-' + images.size;
    const mask = document.createElementNS(svgNS, 'mask');
    mask.id = id;
    mask.setAttribute('maskContentUnits', 'objectBoundingBox');
    mask.setAttribute('x', '0');
    mask.setAttribute('y', '0');
    mask.setAttribute('width', '100%');
    mask.setAttribute('height', '100%');
    const ink = document.createElementNS(svgNS, 'image');
    ink.setAttribute('width', '1');
    ink.setAttribute('height', '1');
    ink.setAttribute('preserveAspectRatio', 'none');
    const ready = new Promise(resolve => {
      ink.addEventListener('load', () => resolve(true), {once: true});
      ink.addEventListener('error', () => resolve(false), {once: true});
    });
    ink.setAttribute('href', url);
    mask.append(ink);
    defs.append(mask);
    const image = {id, ready};
    images.set(file, image);
    return image;
  }

  function typeset(node) {
    const value = node.data.trim();
    const segments = runs[value];
    if (!segments || !node.parentElement ||
        node.parentElement.closest('.print-run, .visually-hidden, script, noscript, style')) return;
    const run = document.createElement('span');
    run.className = 'print-run';
    const original = document.createElement('span');
    original.className = 'print-text';
    original.textContent = value;
    run.append(original);
    const pending = [];
    segments.forEach(([, file, width, height], index) => {
      if (index) run.append(document.createElement('wbr'));
      const piece = document.createElement('span');
      piece.className = 'print-piece';
      piece.style.setProperty('--print-width', width + 'em');
      piece.style.setProperty('--print-height', height + 'em');
      piece.setAttribute('aria-hidden', 'true');
      const image = printImage(file);
      const graphic = document.createElementNS(svgNS, 'svg');
      graphic.setAttribute('aria-hidden', 'true');
      graphic.setAttribute('focusable', 'false');
      const glyphs = document.createElementNS(svgNS, 'rect');
      glyphs.setAttribute('width', '100%');
      glyphs.setAttribute('height', '100%');
      glyphs.setAttribute('fill', 'currentColor');
      glyphs.setAttribute('mask', 'url(#' + image.id + ')');
      graphic.append(glyphs);
      piece.append(graphic);
      run.append(piece);
      pending.push(image.ready);
    });
    const start = node.data.indexOf(value);
    node.replaceWith(node.data.slice(0, start), run, node.data.slice(start + value.length));
    Promise.all(pending).then(loaded => {
      if (loaded.every(Boolean)) run.classList.add('print-ready');
    });
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const originalText = [];
  while (walker.nextNode()) originalText.push(walker.currentNode);
  originalText.forEach(typeset);

  // These are the only fields rewritten while walking or opening an original.
  // Camera transforms, focus and glass reflections never enter this observer.
  const updates = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.TEXT_NODE && node.data.trim()) typeset(node);
      }
    }
  });
  for (const id of ['art-title', 'art-medium', 'art-size', 'art-number',
    'original-title', 'original-credit', 'original-size']) {
    updates.observe(document.getElementById(id), {childList: true});
  }
})();
