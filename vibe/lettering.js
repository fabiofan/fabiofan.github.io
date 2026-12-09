// Display complete text runs from the Canva proof. Leave the source wording in
// the document so that finding, copying and assistive reading still work.
(async () => {
  'use strict';

  // The original fragment scroll can finish before the ink changes line wraps.
  // Once the visitor acts or navigates, their scroll position takes priority.
  const fragment = location.hash;
  const navigation = performance.getEntriesByType('navigation')[0];
  const anchor = fragment && document.getElementById(fragment.slice(1));
  const guard = new AbortController();
  if (anchor && !document.documentElement.classList.contains('vibe-deck') && navigation?.type !== 'back_forward') {
    const options = {capture: true, passive: true, signal: guard.signal};
    const cancel = () => guard.abort();
    for (const event of ['pointerdown', 'wheel', 'touchmove', 'hashchange']) {
      window.addEventListener(event, cancel, options);
    }
    window.addEventListener('keydown', event => {
      if ([' ', 'PageDown', 'PageUp', 'End', 'Home', 'ArrowDown', 'ArrowUp', 'Tab'].includes(event.key)) cancel();
    }, options);
  } else {
    guard.abort();
  }

  if (!window.vibeLettering && document.readyState !== 'complete') {
    await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, {once: true}));
  }
  const artwork = window.vibeLettering;
  if (!artwork || !(CSS.supports('mask-size', '1em') || CSS.supports('-webkit-mask-size', '1em'))) {
    guard.abort();
    return;
  }

  const {lines, boxes, sheets} = artwork;
  const ready = await Promise.all(sheets.map(async ({url, w, h}, index) => {
    const image = new Image();
    // Keep the large offline PNG out of inherited CSS values. Substituting
    // a base64 string into every mask makes the first style pass expensive.
    let imageURL;
    try {
      const response = await fetch(url);
      imageURL = URL.createObjectURL(await response.blob());
      image.src = imageURL;
      await image.decode();
    } catch {
      if (imageURL) URL.revokeObjectURL(imageURL);
      return false;
    }
    const style = document.documentElement.style;
    style.setProperty('--vibe-sheet-' + index, 'url("' + imageURL + '")');
    style.setProperty('--vibe-size-' + index, w + 'em ' + h + 'em');
    return true;
  }));
  if (!ready.some(Boolean)) {
    guard.abort();
    return;
  }

  // Share this styling with the packaging component's shadow tree. Custom
  // elements keep existing button/span selectors and layout rules intact.
  const css = `
    vibe-run { min-width: 0; }
    vibe-piece {
      position: relative;
      display: inline-block;
      vertical-align: -.19em;
      width: var(--piece-width);
      height: var(--piece-height);
      overflow: hidden;
      white-space: pre;
      line-height: 1.15;
    }
    vibe-piece::after {
      content: "";
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: currentColor;
      -webkit-mask: var(--piece-sheet) var(--piece-x) var(--piece-y) / var(--piece-size) no-repeat;
      mask: var(--piece-sheet) var(--piece-x) var(--piece-y) / var(--piece-size) no-repeat;
    }
    vibe-ink-text { color: transparent; text-shadow: none; }
    vibe-ink-text::selection { background: #6494bc80; color: transparent; }
    @media (forced-colors: active), print {
      vibe-piece { display: inline; width: auto; height: auto; white-space: inherit; vertical-align: baseline; }
      vibe-piece::after { display: none; }
      vibe-ink-text { color: inherit; }
    }`;

  function printNode(node) {
    const raw = node.data;
    const key = raw.trim();
    const tokens = lines[key];
    if (!Array.isArray(tokens) || !tokens.length || tokens.join('') !== key) return;
    if (node.parentElement?.closest('script, style, textarea, svg, vibe-run')) return;
    if (tokens.some(token => boxes[token] && !ready[boxes[token][0]])) return;

    const run = document.createElement('vibe-run');
    for (const [index, token] of tokens.entries()) {
      if (index) run.append(document.createElement('wbr'));
      const box = boxes[token];
      if (!box) {
        if (token === ' AI ') {
          const word = document.createElement('span');
          word.lang = 'en';
          word.dataset.glassWord = 'ai';
          word.textContent = 'AI';
          run.append(' ', word, ' ');
        } else {
          run.append(token);
        }
        continue;
      }
      const [sheet, x, y, width, height] = box;
      const piece = document.createElement('vibe-piece');
      piece.style.setProperty('--piece-sheet', 'var(--vibe-sheet-' + sheet + ')');
      piece.style.setProperty('--piece-size', 'var(--vibe-size-' + sheet + ')');
      piece.style.setProperty('--piece-x', -x + 'em');
      piece.style.setProperty('--piece-y', -y + 'em');
      piece.style.setProperty('--piece-width', width + 'em');
      piece.style.setProperty('--piece-height', height + 'em');
      const original = document.createElement('vibe-ink-text');
      original.textContent = token;
      piece.append(original);
      run.append(piece);
    }
    const start = raw.indexOf(key);
    node.replaceWith(raw.slice(0, start), run, raw.slice(start + key.length));
  }

  // Browsers sometimes add spaces between inline images when deriving a
  // button, link or heading name. Capture the original label before drawing.
  function originalLabel(element) {
    let value = '';
    for (const child of element.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        value += child.data;
      } else if (child.nodeType === Node.ELEMENT_NODE && !child.hidden && child.getAttribute('aria-hidden') !== 'true') {
        const label = child.tagName === 'BR' ? ' ' : originalLabel(child);
        value += getComputedStyle(child).display === 'block' ? ' ' + label + ' ' : label;
      }
    }
    return value;
  }

  function typeset(root) {
    const style = document.createElement('style');
    style.textContent = css;
    (root === document.body ? document.head : root).append(style);
    for (const el of root.querySelectorAll('a, button, h2, h3, h4')) {
      if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) continue;
      const label = originalLabel(el).replace(/\s+/g, ' ').trim();
      if (/\p{Script=Han}/u.test(label)) el.setAttribute('aria-label', label);
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const originals = [];
    while (walker.nextNode()) originals.push(walker.currentNode);
    originals.forEach(printNode);

    // The application replaces only the text inside these live fields.
    // Selection, slider movement and class/style edits need no re-typesetting.
    const updates = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === Node.TEXT_NODE && node.isConnected) printNode(node);
        }
      }
    });
    for (const field of root.querySelectorAll('[data-live-lettering], #image-caption')) {
      updates.observe(field, {childList: true});
    }
  }

  typeset(document.body);
  const packaging = document.querySelector('packaging-demo')?.shadowRoot;
  if (packaging) typeset(packaging);
  document.dispatchEvent(new Event('vibe-lettering-ready'));
  if (!guard.signal.aborted) {
    if (document.readyState !== 'complete') {
      await new Promise(resolve => window.addEventListener('load', resolve, {once: true}));
    }
    await new Promise(requestAnimationFrame);
    if (!guard.signal.aborted && location.hash === fragment) {
      anchor.scrollIntoView({block: 'start', behavior: 'instant'});
    }
    guard.abort();
  }
  document.documentElement.dataset.vibeLettering = ready.every(Boolean) ? 'ready' : 'partial';
})();
