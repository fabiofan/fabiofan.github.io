(() => {
  const root = document.documentElement;
  const scenes = [...document.querySelectorAll('main [data-scene]')];
  const links = [...document.querySelectorAll('.mast a[href^="#"]')];
  const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if (!scenes.length || !window.vibeTransition) return;

  function sceneFor(hash) {
    if (!hash || hash === '#top') return 0;
    if (hash === '#tools') return scenes.findIndex(scene => scene.dataset.scene === 'booth');
    const content = document.getElementById(hash.slice(1));
    return scenes.indexOf(content?.closest('[data-scene]'));
  }

  let current = Math.max(0, sceneFor(location.hash));
  let turning = false;
  let pendingJump;
  function updateMast() {
    for (const link of links) {
      if (sceneFor(link.hash) === current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }
  scenes.forEach((scene, i) => {
    scene.classList.toggle('scene-current', i === current);
    scene.inert = i !== current;
  });
  root.classList.add('vibe-deck');
  updateMast();

  function hasRoom(scene, direction) {
    return direction < 0 ? scene.scrollTop > 2 : scene.scrollTop + scene.clientHeight < scene.scrollHeight - 2;
  }

  async function go(index, {historyEntry = true, explicit = false, focus = false} = {}) {
    if (index < 0 || index >= scenes.length) return;
    if (turning) {
      if (explicit) pendingJump = {index, historyEntry, explicit, focus};
      return;
    }
    const to = scenes[index];
    if (index === current) {
      if (explicit) to.scrollTop = 0;
      return;
    }
    const from = scenes[current];
    const direction = Math.sign(index - current);
    const moveFocus = focus || from.contains(document.activeElement);
    turning = true;
    from.classList.replace('scene-current', 'scene-leaving');
    from.inert = true;
    to.classList.add('scene-current');
    to.inert = true;
    current = index;
    // Reading backwards resumes at the end of a long panel. A direct chapter
    // link always arrives at its heading.
    to.scrollTop = explicit || direction > 0 ? 0 : to.scrollHeight;
    if (historyEntry) history.pushState(null, '', '#' + to.dataset.scene);
    updateMast();
    document.dispatchEvent(new Event('vibe-scene-change'));
    try {
      await window.vibeTransition.play(from, to, direction);
    } finally {
      from.classList.remove('scene-leaving');
      to.inert = false;
      turning = false;
      if (moveFocus) {
        const heading = to.querySelector('h1,h2');
        heading.tabIndex = -1;
        heading.focus({preventScroll: true});
      }
      if (pendingJump) {
        const next = pendingJump;
        pendingJump = null;
        go(next.index, next);
      }
    }
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const index = sceneFor(link.hash);
    if (index < 0) return;
    event.preventDefault();
    go(index, {explicit: true, focus: !event.detail});
  });
  // Back/forward, direct fragment edits and bfcache restoration use the
  // browser's own history entry instead of appending a new one.
  function restore() {
    const index = sceneFor(location.hash);
    if (index >= 0 && (turning || index !== current)) go(index, {explicit: true, historyEntry: false});
  }
  window.addEventListener('hashchange', restore);
  window.addEventListener('pageshow', restore);

  function overControl(event, selector) {
    return event.composedPath().some(node => node instanceof Element && node.matches(selector));
  }
  const editing = 'input, select, textarea, [contenteditable]:not([contenteditable="false"]), [role="slider"]';
  const controls = editing + ', button, summary, a, label, canvas';
  function modalOpen() {return document.querySelector('dialog[open]') !== null}

  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing || modalOpen()) return;
    const direction = {ArrowUp:-1, PageUp:-1, ArrowDown:1, PageDown:1}[event.key];
    if (!direction || event.shiftKey || overControl(event, editing)) return;
    event.preventDefault();
    if (turning || event.repeat) return;
    const scene = scenes[current];
    if (hasRoom(scene, direction)) {
      scene.scrollBy({top: direction * scene.clientHeight * .88, behavior: lessMotion.matches ? 'instant' : 'smooth'});
    } else {
      go(current + direction, {focus: true});
    }
  });

  // Once a wheel gesture starts, give it to either the panel or the page
  // turn for its whole lifetime, including a trackpad's momentum tail.
  let lastWheel = -Infinity;
  let wheelMode = '';
  let wheelDistance = 0;
  let lastWheelDirection = 0;
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || event.defaultPrevented || modalOpen() || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const scene = scenes[current];
    const now = performance.now();
    const direction = Math.sign(event.deltaY);
    if (now - lastWheel > 190 || direction !== lastWheelDirection) {
      wheelDistance = 0;
      wheelMode = turning ? 'spent' : hasRoom(scene, direction) ? 'read' : 'turn';
    }
    lastWheel = now;
    lastWheelDirection = direction;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scene.clientHeight : 1;
    const delta = event.deltaY * unit;
    if (wheelMode === 'read' && !turning) {
      if (!event.composedPath().includes(scene)) {
        event.preventDefault();
        scene.scrollTop += delta;
      }
      return;
    }
    event.preventDefault();
    if (wheelMode !== 'turn' || turning) return;
    wheelDistance += delta;
    if (Math.abs(wheelDistance) < 36) return;
    wheelMode = 'spent';
    go(current + direction);
  }, {passive: false});

  let swipe;
  window.addEventListener('touchstart', event => {
    swipe = null;
    if (event.touches.length !== 1 || turning || modalOpen() || overControl(event, controls)) return;
    const {clientX: x, clientY: y} = event.touches[0];
    const scene = scenes[current];
    swipe = {x, y, index: current, atTop: !hasRoom(scene, -1), atEnd: !hasRoom(scene, 1)};
  }, {passive: true});
  window.addEventListener('touchcancel', () => {swipe = null}, {passive: true});
  window.addEventListener('touchend', event => {
    const start = swipe;
    swipe = null;
    if (!start || event.touches.length || turning || start.index !== current || modalOpen()) return;
    const {clientX, clientY} = event.changedTouches[0];
    const dy = start.y - clientY;
    if (Math.abs(dy) < 42 || Math.abs(dy) <= Math.abs(start.x - clientX) * 1.2) return;
    if (dy > 0 ? start.atEnd : start.atTop) go(current + Math.sign(dy));
  }, {passive: true});
})();
