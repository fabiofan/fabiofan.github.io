(() => {
  const body = document.body;
  const track = document.querySelector('.film-track');
  const intro = track.querySelector('.section-intro');
  const opening = track.querySelector('.prologue');
  const ending = track.querySelector('.epilogue');
  const canvas = track.querySelector('.emulsion');
  const controls = track.querySelector('.film-controls');
  const caption = controls.querySelector('.shot-caption');
  const zoom = controls.querySelector('.full-image');
  const chapterNav = document.querySelector('[data-chapter-nav]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const shots = Array.from(track.querySelectorAll('.film-shot'), figure => {
    const image = figure.querySelector('img');
    const [x, y] = image.dataset.focus.split(' ').map(Number);
    image.style.objectPosition = (x * 100) + '% ' + (y * 100) + '%';
    return {figure, image, label:figure.querySelector('figcaption span').textContent};
  });
  const last = shots.length + 1;
  const photoDissolveMs = 1550;
  const textFadeMs = 290;
  // The chapter introduction occupies the beat before the film's original zero.
  const beats = 1 + last + .32;
  const markers = document.createElement('div');
  markers.className = 'film-markers';
  markers.setAttribute('aria-hidden', 'true');
  const anchors = [intro, opening, ...shots.map(shot => shot.figure), ending].map((node, index) => {
    if (!node.id) return null;
    const mark = document.createElement('span');
    mark.className = 'film-marker';
    mark.style.setProperty('--index', index);
    markers.append(mark);
    return {node, mark, id:node.id};
  }).filter(Boolean);
  track.style.setProperty('--beats', beats);
  let enabled = false;
  let renderer;
  let pendingFrame = 0;
  let activeLabel;
  let unit = 1;
  let displayedBeat = -1;
  let previousPaint = null;
  let holdUntil = 0;
  let previousY = window.scrollY;
  let direction = 1;
  let keyboardNode = null;

  const clamp = t => Math.max(0, Math.min(1, t));
  function ease(t) {
    t = clamp(t);
    return t * t * (3 - 2 * t);
  }

  function holdWidth(node) {
    return node <= 0 || node === last ? .30 : .22;
  }

  function sceneAt(raw) {
    const node = Math.floor(raw);
    const start = holdWidth(node);
    const travel = 1 - start - holdWidth(node + 1);
    return node + clamp((raw - node - start) / travel);
  }

  function scrollBeat(now) {
    const raw = -track.getBoundingClientRect().top / unit - 1;
    const target = sceneAt(Math.max(-1, Math.min(last, raw)));
    const elapsed = previousPaint === null ? 0 : Math.max(0, Math.min(40, now - previousPaint));
    if (previousPaint === null || (raw > beats - 1 && last - displayedBeat > 2)) {
      // Restore deep links and long jumps to the footer immediately. Ordinary
      // Page Up / Down strokes at either end still travel through the dissolve.
      displayedBeat = target;
      holdUntil = 0;
    } else if (target !== displayedBeat) {
      if (now >= holdUntil) {
        const forward = target > displayedBeat;
        const nextNode = forward ? Math.floor(displayedBeat) + 1 : Math.ceil(displayedBeat) - 1;
        const pairStart = forward ? nextNode - 1 : nextNode;
        const betweenPhotos = pairStart >= 1 && pairStart < last - 1;
        const step = elapsed / (betweenPhotos ? photoDissolveMs : textFadeMs);
        displayedBeat = forward
          ? Math.min(target, nextNode, displayedBeat + step)
          : Math.max(target, nextNode, displayedBeat - step);
        if (displayedBeat === nextNode) {
          holdUntil = now + (nextNode <= 0 || nextNode === last ? 560 : 360);
        }
      }
      if (displayedBeat !== target) schedule();
    }
    previousPaint = now;
    return displayedBeat;
  }

  function onScroll() {
    const y = window.scrollY;
    if (y !== previousY) direction = Math.sign(y - previousY);
    previousY = y;
    schedule();
  }

  function turnPage(event) {
    if (!enabled || !['ArrowUp', 'ArrowDown'].includes(event.key) || event.defaultPrevented ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    if (document.querySelector('dialog[open]') || event.target.isContentEditable ||
        event.target.closest?.('input, select, textarea, [role="slider"]')) return;

    const step = event.key === 'ArrowDown' ? 1 : -1;
    const rect = track.getBoundingClientRect();
    if (rect.top > 1 || rect.bottom <= 0) return;
    const raw = -rect.top / unit - 1;
    const inFooter = chapterNav.getBoundingClientRect().top < window.innerHeight - 1 ||
      (keyboardNode === last + 1 && chapterNav.contains(document.activeElement));
    if (inFooter && step > 0) return;

    // During a rapid second press the selected stop can be ahead of the image
    // dissolving on screen. A wheel or touch move gives control back to that image.
    const atKeyboardStop = keyboardNode !== null && Math.abs(raw - keyboardNode) * unit < 2;
    const current = inFooter ? last + 1 : atKeyboardStop ? keyboardNode : displayedBeat;
    const next = step > 0 ? Math.floor(current) + 1 : Math.ceil(current) - 1;
    if (next < -1) return;
    event.preventDefault();
    if (event.repeat) return;
    keyboardNode = next;
    if (next > last) {
      chapterNav.scrollIntoView({block:'end', behavior:'smooth'});
      chapterNav.querySelector('a')?.focus({preventScroll:true});
      return;
    }
    if (inFooter && chapterNav.contains(document.activeElement)) document.activeElement.blur();
    // The stage is sticky. Move its scroll position directly and let the existing
    // dissolve animate the picture, so one key never triggers two animations.
    holdUntil = 0;
    window.scrollTo({top:window.scrollY + rect.top + (next + 1) * unit, behavior:'instant'});
    schedule();
  }

  function settle() {
    if (!enabled || document.querySelector('dialog[open]')) return;
    const top = track.getBoundingClientRect().top;
    const raw = -top / unit - 1;
    if (raw <= -1 || raw >= last || Number.isInteger(sceneAt(raw))) return;
    // Complete a released gesture in its own direction. Small wheel strokes inside
    // a still frame keep their native position and can accumulate for the next gesture.
    const node = direction > 0 ? Math.ceil(raw) : Math.floor(raw);
    window.scrollTo({top:window.scrollY + top + (node + 1) * unit, behavior:'smooth'});
  }

  function listenForRelease() {
    if ('onscrollend' in window) {
      window.addEventListener('scrollend', settle);
      return;
    }
    let timer;
    let touching = false;
    function afterIdle() {
      clearTimeout(timer);
      if (!touching) timer = setTimeout(settle, 180);
    }
    function touchChanged(event) {
      touching = event.touches.length > 0;
      afterIdle();
    }
    window.addEventListener('scroll', afterIdle, {passive:true});
    for (const event of ['touchstart', 'touchend', 'touchcancel']) {
      window.addEventListener(event, touchChanged, {passive:true});
    }
  }

  function showInk(card, opacity) {
    card.style.opacity = opacity;
    card.style.visibility = opacity > 0 ? 'visible' : 'hidden';
    const blur = (1 - opacity) ** 1.4 * 3.2;
    card.style.setProperty('--ink-focus', blur.toFixed(2) + 'px');
  }

  function paint(now = performance.now()) {
    pendingFrame = 0;
    if (!enabled) return;
    const beat = scrollBeat(now);
    const handoff = clamp(beat + 1);
    const position = Math.max(0, beat);
    const index = Math.min(last - 1, Math.floor(position));
    const local = position - index;
    const firstPair = index === 0;
    const lastPair = index === last - 1;
    const a = shots[index - 1];
    const b = shots[index];
    // Both ends use the same long optical dissolve, directly from scroll distance.
    const distanceFromText = lastPair ? 1 - local : local;
    const ink = 1 - ease((distanceFromText - .045) / .955);
    const exposure = ease((distanceFromText - .09) / .91);
    showInk(intro, 1 - ease((handoff - .12) / .62));
    showInk(opening, firstPair ? ink * ease((handoff - .35) / .62) : 0);
    showInk(ending, lastPair ? ink : 0);

    for (const shot of shots) {
      let alpha = 0;
      if (shot === a) alpha = lastPair ? exposure : 1;
      if (shot === b) alpha = firstPair ? exposure : ease(local);
      shot.figure.style.visibility = alpha > 0 ? 'visible' : 'hidden';
      shot.figure.style.opacity = alpha;
    }
    let granular = false;
    if (a && b && local > 0 && local < 1 && renderer) {
      // The grain shader eases each patch itself. Give it the entire transition.
      granular = renderer.draw(a.image, b.image, local);
    }
    canvas.style.visibility = granular ? 'visible' : 'hidden';

    const subject = local < .5 ? a : b;
    const amount = Math.max(local, 1 - local);
    const labelOpacity = ease((amount - .5) / .48);
    const showLabel = subject && labelOpacity > 0;
    controls.hidden = !showLabel;
    if (showLabel) {
      controls.style.opacity = labelOpacity;
      if (activeLabel !== subject) {
        activeLabel = subject;
        caption.textContent = subject.label;
        zoom.dataset.photo = subject.image.getAttribute('src');
        zoom.dataset.caption = subject.label;
        zoom.setAttribute('aria-label', '查看' + subject.label + '全图');
      }
    }
  }

  function schedule() {
    if (enabled && !pendingFrame) pendingFrame = requestAnimationFrame(paint);
  }
  function measure() {
    if (!enabled) return;
    keyboardNode = null;
    unit = markers.getBoundingClientRect().height / beats;
    previousPaint = null;
    schedule();
  }
  function prepareRenderer() {
    if (!enabled || renderer !== undefined || location.protocol === 'file:') return;
    renderer = window.createDaliDissolve?.(canvas) || null;
    schedule();
  }
  function configure() {
    enabled = !reduced.matches && CSS.supports('position', 'sticky') && CSS.supports('height', '1svh');
    body.classList.toggle('is-film', enabled);
    if (enabled) track.append(markers);
    for (const {node, mark, id} of anchors) {
      const [from, to] = enabled ? [node, mark] : [mark, node];
      from.removeAttribute('id');
      to.id = id;
    }
    if (enabled) {
      measure();
      paint();
      if ('requestIdleCallback' in window) requestIdleCallback(prepareRenderer, {timeout:600});
      else setTimeout(prepareRenderer, 150);
    } else {
      markers.remove();
      for (const el of [intro, opening, ending, ...shots.map(s => s.figure)]) {
        el.style.removeProperty('visibility');
        el.style.removeProperty('opacity');
      }
      intro.style.removeProperty('--ink-focus');
      opening.style.removeProperty('--ink-focus');
      ending.style.removeProperty('--ink-focus');
      controls.hidden = true;
      canvas.style.visibility = 'hidden';
      renderer?.dispose();
      renderer = undefined;
    }
  }

  configure();
  // Moving IDs onto the scroll timeline must also preserve old links to individual scenes.
  const initialAnchor = anchors.find(anchor => '#' + anchor.id === location.hash);
  if (initialAnchor && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') {
    requestAnimationFrame(() => document.getElementById(initialAnchor.id)?.scrollIntoView());
  }
  for (const {image} of shots) image.addEventListener('load', schedule);
  window.addEventListener('scroll', onScroll, {passive:true});
  window.addEventListener('keydown', turnPage);
  listenForRelease();
  window.addEventListener('hashchange', measure);
  window.addEventListener('resize', measure, {passive:true});
  window.addEventListener('pageshow', measure);
  reduced.addEventListener('change', configure);
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(track);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    renderer?.dispose();
    renderer = null;
    canvas.style.visibility = 'hidden';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = undefined;
    prepareRenderer();
  });
})();
