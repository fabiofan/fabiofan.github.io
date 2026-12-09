(() => {
  const identity = 'translate3d(0, 0, 0) scale(1)';

  // All transforms use the image layer's upper-left corner as their origin.
  function pose(scale, x, y) {
    return `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  }

  function zoom(width, height, scale, focusX, focusY) {
    return pose(scale, (1 - scale) * width * focusX, (1 - scale) * height * focusY);
  }

  function visibleAnchor(layer, scene, width, height) {
    const image = layer.querySelector('img');
    if (!scene?.anchor || !image?.naturalWidth || !image.naturalHeight) return null;
    const cover = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawn = [image.naturalWidth * cover, image.naturalHeight * cover];
    const position = getComputedStyle(image).objectPosition.split(/\s+/).map(parseFloat);
    return [width, height].map((edge, i) => {
      const start = (edge - drawn[i]) * (Number.isFinite(position[i]) ? position[i] / 100 : 0.5);
      return start + drawn[i] * scene.anchor[i];
    });
  }

  // Find a point both photographs can move their title to while covering the viewport.
  function matchTitles(oldLayer, newLayer, from, to, width, height) {
    const a = visibleAnchor(oldLayer, from, width, height);
    const b = visibleAnchor(newLayer, to, width, height);
    if (!a || !b) return null;
    const edges = [width, height];
    if (edges.some((n, i) => Math.min(a[i], b[i]) <= 0 || Math.max(a[i], b[i]) >= n)) return null;
    const scale = Math.max(1.12, ...edges.map((n, i) => n / (n - Math.abs(a[i] - b[i])))) + .015;
    // If a very narrow crop hides most of the sign, use the ordinary push-in instead.
    if (scale > 1.85) return null;
    const target = edges.map((n, i) => {
      const lo = n - scale * (n - Math.max(a[i], b[i]));
      const hi = scale * Math.min(a[i], b[i]);
      return Math.min(hi, Math.max(lo, (a[i] + b[i]) / 2));
    });
    const centreOn = (anchor, s) => pose(s, target[0] - s * anchor[0], target[1] - s * anchor[1]);
    return {
      duration: 860,
      outgoing: [
        { transform: identity, offset: 0 },
        { transform: centreOn(a, scale), offset: .42 },
        { transform: centreOn(a, scale + .025), offset: .54 },
        { transform: centreOn(a, scale + .025), offset: 1 }
      ],
      incoming: [
        { transform: centreOn(b, scale), opacity: 0, offset: 0 },
        { transform: centreOn(b, scale), opacity: 0, offset: .42 },
        { transform: centreOn(b, scale + .025), opacity: 1, offset: .54 },
        { transform: identity, opacity: 1, offset: 1 }
      ]
    };
  }

  function cameraMove(key, from, to, backward, width, height) {
    const z = (scale, x = .5, y = .5) => zoom(width, height, scale, x, y);
    let exit = z(1.09, .54, .50);
    let entry = z(1.07, .46, .50);
    let duration = 760;
    let wipe = false;
    if (key === 'dali') {
      exit = z(1.25, backward ? .09 : .93, .49);
      entry = z(1.16, backward ? .91 : .09, .5);
      duration = 820;
      wipe = CSS.supports('mask-image', 'linear-gradient(black, transparent)');
    } else if (key === 'morandi') {
      // The framed picture is just left of the child's raised hand in the opening photo.
      exit = from?.file === 'look.webp' ? z(1.40, .11, .24) : z(1.12, .40, .55);
      entry = to?.file === 'look.webp' ? z(1.40, .11, .24) : z(1.10, .48, .54);
      duration = 840;
    }
    const outgoing = [{ transform: identity }, { transform: exit }];
    const incoming = [
      { transform: entry, opacity: 0, offset: 0 },
      { transform: entry, opacity: 0, offset: .39 },
      { transform: entry, opacity: 1, offset: .51 },
      { transform: identity, opacity: 1, offset: 1 }
    ];
    if (wipe) {
      const maskImage = `linear-gradient(${backward ? 270 : 90}deg, transparent 46%, black 54%)`;
      const start = backward ? '100% 50%' : '0% 50%';
      const end = backward ? '0% 50%' : '100% 50%';
      incoming.length = 0;
      incoming.push(
        {transform: entry, opacity: 1, offset: 0, maskPosition: start},
        {transform: identity, opacity: 1, offset: 1, maskPosition: end}
      );
      for (const frame of incoming) {
        Object.assign(frame, {maskImage, maskSize: '350% 100%', maskRepeat: 'no-repeat'});
      }
    }
    return { duration, incoming, outgoing };
  }

  window.moveBetweenScenes = async function ({ project, from, to, oldLayer, newLayer, direction, reduce }) {
    const key = typeof project === 'string' ? project : project.id;
    const scenes = window.venueScenes?.[key] ?? [];
    const previous = typeof from === 'number' ? scenes[from] : from;
    const next = typeof to === 'number' ? scenes[to] : to;
    const width = newLayer.clientWidth;
    const height = newLayer.clientHeight;
    newLayer.style.opacity = '1';
    const animations = [];
    try {
      if (reduce || !oldLayer?.animate || !width || !height) return;
      const matched = key === 'forum' && matchTitles(oldLayer, newLayer, previous, next, width, height);
      const move = matched || cameraMove(key, previous, next, direction < 0, width, height);
      const options = { duration: move.duration, easing: 'cubic-bezier(.33,0,.26,1)', fill: 'both' };
      for (const [layer, frames] of [[oldLayer, move.outgoing], [newLayer, move.incoming]]) {
        const keyframes = frames.map(frame => ({ ...frame, transformOrigin: '0 0' }));
        animations.push(layer.animate(keyframes, options));
      }
      await Promise.all(animations.map(animation => animation.finished.catch(() => {})));
    } finally {
      if (oldLayer) oldLayer.style.opacity = '0';
      for (const animation of animations) animation.cancel();
      newLayer.style.opacity = '1';
    }
  };
})();
