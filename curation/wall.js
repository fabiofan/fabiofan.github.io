(() => {
  const scenes = new WeakMap();
  const identity = 'translate3d(0,0,0) scale(1,1)';
  const easing = 'cubic-bezier(.23,.71,.26,1)';

  function turnCorner(stage, image) {
    const layer = image.parentElement;
    const wall = image.cloneNode(false);
    wall.className = '';
    wall.alt = '';
    wall.setAttribute('aria-hidden', 'true');
    Object.assign(wall.style, {
      position: 'absolute', inset: '0', pointerEvents: 'none',
      transformOrigin: '0 50%', maxWidth: 'none'
    });
    const original = { transform: image.style.transform, origin: image.style.transformOrigin };
    image.style.transformOrigin = '0 50%';
    layer.append(wall);

    let motions = [];
    let closing;
    let size = '';
    function position(animate) {
      const w = image.clientWidth, h = image.clientHeight;
      if (!w || !h || size === w + 'x' + h) return;
      size = w + 'x' + h;
      const cover = Math.max(w / image.naturalWidth, h / image.naturalHeight);
      const offsets = getComputedStyle(image).objectPosition.split(/\s+/).map(parseFloat);
      const x = (w - image.naturalWidth * cover) * offsets[0] / 100;
      const y = (h - image.naturalHeight * cover) * offsets[1] / 100;

      // On the source photograph the wall falls from x=556 at the top to x=550 at the floor.
      const edgeAt = screenY => x + 556 * cover - (screenY - y) * 6 / 864;
      const top = edgeAt(0), bottom = edgeAt(h), edge = (top + bottom) / 2;
      for (const motion of motions) motion.cancel();
      motions = [];
      if (Math.min(top,bottom) < w * .09 || Math.max(top,bottom) > w * .83) {
        wall.hidden = true;
        wall.style.display = 'none';
        image.style.transform = original.transform;
        return;
      }
      wall.hidden = false;
      wall.style.display = 'block';
      wall.style.clipPath = 'polygon(0 0,' + top + 'px 0,' + bottom + 'px 100%,0 100%)';
      const travel = Math.min(54, w * .055, edge * .28);
      // The far wall expands towards its right edge. Move its seam just underneath the
      // near wall so the animation never exposes the original foreground a second time.
      const overlap = Math.max(2, Math.abs(top - bottom) * .25);
      const stretch = (travel + overlap + Math.min(9, w * .007)) / (w - edge);
      const rear = 'translate3d(' + (-travel - overlap - edge * stretch) + 'px,0,0) scale(' + (1 + stretch) + ',1.025)';
      const near = 'translate3d(' + (-travel) + 'px,0,0) scale(1,1.045)';
      for (const [node,end] of [[image,rear],[wall,near]]) {
        node.style.transform = end;
        if (animate) motions.push(node.animate([{transform:identity},{transform:end}], {duration:660,easing}));
      }
    }
    const observer = new ResizeObserver(() => position(false));
    position(true);
    observer.observe(layer);
    return {
      stop(reduce) {
        if (closing) return closing;
        observer.disconnect();
        const starts = [image,wall].map(node => getComputedStyle(node).transform);
        for (const motion of motions) motion.cancel();
        motions = [];
        if (!reduce && !wall.hidden && layer.isConnected) {
          motions = [image,wall].map((node,i) => node.animate(
            [{transform:starts[i]},{transform:identity}], {duration:155,easing:'ease-out',fill:'both'}
          ));
        }
        closing = Promise.all(motions.map(a => a.finished.catch(() => {}))).then(() => {
          image.style.transform = original.transform;
          image.style.transformOrigin = original.origin;
          for (const motion of motions) motion.cancel();
          wall.remove();
          scenes.delete(stage);
        });
        return closing;
      }
    };
  }

  window.settleVenueWall = function ({stage,image,active,reduce}) {
    const scene = scenes.get(stage);
    if (!active || reduce) return scene?.stop(reduce) ?? Promise.resolve();
    if (scene || !image?.naturalWidth || !image.parentElement || !image.animate || !window.ResizeObserver) {
      return Promise.resolve();
    }
    scenes.set(stage, turnCorner(stage, image));
    return Promise.resolve();
  };
})();
