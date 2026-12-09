/* The lens and the lettering reflect the same moving studio light. */
window.PeepholeLight = (() => {
  'use strict';

  function layer(parent, className) {
    const node = document.createElement('div');
    node.className = className;
    parent.appendChild(node);
    return node;
  }

  function mount(optics) {
    const shell = layer(optics, 'lens-light');
    shell.setAttribute('aria-hidden', 'true');
    const inner = layer(shell, 'lens-light-glass');
    const panel = layer(inner, 'lens-light-panel');
    const reflected = layer(inner, 'lens-light-return');
    const rim = layer(shell, 'lens-light-rim');
    const arc = layer(rim, 'lens-light-arc');
    const unsubscribe = window.PortfolioGlass.subscribeLight(({x, y, scroll}) => {
      const elevation = Math.max(-1, Math.min(1, y + scroll * .60));
      // The two surfaces of the curved glass pick up the strip at different angles.
      panel.style.transform = 'translate3d(' + (x * 29) + '%,' + (elevation * 21) +
        '%,0) rotate(' + (-21 + x * 9) + 'deg)';
      reflected.style.transform = 'translate3d(' + (-x * 16) + '%,' + (-elevation * 15) + '%,0)';
      arc.style.transform = 'rotate(' + (x * 59 + elevation * 19 - 16) + 'deg)';
    });
    let lastX, lastY, lastScale;
    return {
      place(x, y, scale) {
        if (x === lastX && y === lastY && scale === lastScale) return;
        lastX = x; lastY = y; lastScale = scale;
        // Artwork coordinates: fixed lacquer rim and glass, centered on (950, 533).
        shell.style.transform = 'translate3d(' + (x - 482 * scale) + 'px,' +
          (y - 496 * scale) + 'px,0) scale(' + scale + ')';
        shell.style.visibility = 'visible';
      },
      destroy() {
        unsubscribe();
        shell.remove();
      }
    };
  }
  return {mount};
})();
