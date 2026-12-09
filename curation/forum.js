(() => {
  const track = document.querySelector('.film-track');
  if (!track) return;

  const stage = track.querySelector('.film-stage');
  const cards = [...stage.querySelectorAll('.film-card, .film-shot')];
  const controls = stage.querySelector('.film-controls');
  const caption = controls.querySelector('.shot-caption');
  const detail = controls.querySelector('.full-image');
  const canvas = stage.querySelector('.emulsion');
  const footer = document.querySelector('[data-chapter-nav]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = document.body.dataset.project === 'morandi'
    ? matchMedia('(max-width: 299px), (max-height: 279px)') : null;
  const restoringHistory = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  const last = cards.length - 1;
  const beats = last + .32;
  const markers = document.createElement('div');
  markers.className = 'film-markers';
  markers.setAttribute('aria-hidden', 'true');
  const stops = cards.map((card, index) => {
    const marker = document.createElement('span');
    marker.className = 'film-marker';
    marker.style.setProperty('--index', index);
    markers.append(marker);
    const img = card.matches('.film-shot') ? card.querySelector('img') : null;
    if (img) {
      const setAspect = () => {
        const width = Number(img.getAttribute('width')) || img.naturalWidth;
        const height = Number(img.getAttribute('height')) || img.naturalHeight;
        if (width && height) card.style.setProperty('--still-aspect', String(width / height));
      };
      setAspect();
      if (!card.style.getPropertyValue('--still-aspect')) img.addEventListener('load', setAspect, {once:true});
    }
    if (img?.dataset.focus) {
      const [x, y] = img.dataset.focus.trim().split(/\s+/).map(Number);
      img.style.objectPosition = (x * 100) + '% ' + (y * 100) + '%';
    }
    return {card, id:card.id, marker, img, alpha:undefined,
      focusInk:card.querySelector('.forum-title-card,.forum-colophon'),
      button:card.querySelector('[data-photo]'),
      label:card.querySelector('figcaption > span')};
  });
  const studies = stops.find(stop => stop.card.matches('.forum-studies'));
  const paletteTitle = stops[0].card.hasAttribute('data-palette-exit') ? stops[0] : null;
  const gesture = studies?.card.querySelector('.gesture-video');
  const lines = [...(studies?.card.querySelectorAll('.kv-line') || [])];
  const transitions = stops.slice(1).map((to, i) => {
    const from = stops[i];
    if (from === paletteTitle) return 1650;
    if (from.img && to.img) return 1550;
    if (from === studies || to === studies) return 780;
    return 290;
  });
  track.style.setProperty('--beats', beats);
  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = value => value * value * (3 - 2 * value);
  let enabled = false, unit = 1, beat = 0, previousTime = null;
  let previousScroll = window.scrollY, direction = 1, heldUntil = 0;
  let frame = 0, keyStop = null, travelling = false, renderer, prepareQueued = false;
  let lastSize = '', labelled, focusAfterTravel = null, studiesActive = false, lineTween;
  const plates = new Map();

  function schedule() {
    if (enabled && !frame) frame = requestAnimationFrame(paint);
  }
  function rawBeat() {
    return -track.getBoundingClientRect().top / unit;
  }
  function destination(raw) {
    const value = Math.max(0, Math.min(last, raw));
    const lower = Math.floor(value);
    const palettePair = stops[lower] === paletteTitle;
    const leftHold = palettePair ? .04 : holdWidth(stops[lower]);
    const rightHold = palettePair ? .04 : holdWidth(stops[Math.min(last, lower + 1)]);
    return lower + clamp((value - lower - leftHold) / (1 - leftHold - rightHold));
  }
  function holdWidth(stop) {
    if (stop === studies) return .34;
    return stop.img ? .22 : .30;
  }
  function advance(now) {
    const raw = rawBeat();
    const target = destination(raw);
    if (previousTime === null || (raw > last + .30 && last - beat > 2)) beat = target;
    else if (beat !== target && now >= heldUntil) {
      const sign = Math.sign(target - beat);
      const edge = sign > 0 ? Math.floor(beat) + 1 : Math.ceil(beat) - 1;
      const lower = sign > 0 ? edge - 1 : edge;
      const duration = transitions[lower];
      const elapsed = travelling ? now - previousTime : 0;
      const distance = Math.min(Math.abs(target - beat), Math.abs(edge - beat), elapsed / duration);
      beat += sign * distance;
      if (beat === edge) {
        const arrived = stops[edge];
        heldUntil = now + (arrived === studies ? 900 : arrived.img ? 360 : 560);
      }
    }
    previousTime = now;
    travelling = beat !== target;
    if (travelling) schedule();
  }

  function resetRenderer() {
    renderer?.dispose();
    renderer = undefined;
    plates.clear();
  }

  // A contain-fitted plate preserves the DOM photograph's exact position,
  // rounded outline and transparent margins in the full-aperture dissolve.
  function plate(stop) {
    const img = stop.img;
    if (!img.complete || !img.naturalWidth) return null;
    if (plates.has(img)) return plates.get(img);
    const style = getComputedStyle(img);
    if (style.objectFit !== 'contain') return img;

    const surface = document.createElement('canvas');
    const aperture = canvas.getBoundingClientRect();
    const w = aperture.width, h = aperture.height;
    if (!w || !h) return null;
    const density = Math.min(devicePixelRatio || 1, 1.6, 2048 / Math.max(w, h));
    surface.width = Math.round(w * density);
    surface.height = Math.round(h * density);
    const ctx = surface.getContext('2d');
    if (!ctx) return null;
    const box = img.getBoundingClientRect();
    const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
    const width = img.naturalWidth * scale, height = img.naturalHeight * scale;
    const focus = (img.dataset.focus || '.5 .5').split(/\s+/).map(Number);
    // The DOM rasterizes a native-size photograph on device pixels. Matching
    // that origin avoids a half-pixel resample on an odd-height original.
    const align = offset => scale === 1 ? Math.round(offset * devicePixelRatio) / devicePixelRatio : offset;
    const x = align(box.left - aperture.left + (box.width - width) * focus[0]);
    const y = align(box.top - aperture.top + (box.height - height) * focus[1]);
    ctx.scale(surface.width / w, surface.height / h);
    const radius = Math.min(parseFloat(style.borderTopLeftRadius) || 0, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, x, y, width, height);
    // A canvas is a WebGL pixel source. Supply the image metadata read by
    // the shared shader so the fitted plate can be uploaded immediately.
    Object.assign(surface, {
      currentSrc:img.currentSrc || img.src,
      naturalWidth:surface.width,
      naturalHeight:surface.height,
      complete:true
    });
    plates.set(img, surface);
    return surface;
  }

  function resetLines() {
    lineTween?.kill();
    lineTween = null;
    if (!lines.length || !window.gsap) return;
    const state = enabled ? {y:9, opacity:0} : {clearProps:'transform,opacity'};
    gsap.set(lines, state);
  }
  function playGesture() {
    if (!gesture || document.hidden || gesture.ended) return;
    // A blocked or unavailable clip leaves the original artwork in view.
    gesture.play().catch(() => {});
  }
  function presentStudies(active) {
    if (studiesActive === active) return;
    studiesActive = active;
    if (active) {
      if (lines.length && window.gsap) {
        lineTween = gsap.to(lines, {
          y:0, opacity:1, duration:1.3, stagger:.48, ease:'power2.out', overwrite:'auto'
        });
      }
      if (gesture) {
        gesture.muted = true;
        gesture.playsInline = true;
        gesture.loop = false;
        playGesture();
      }
    } else {
      resetLines();
      if (gesture) {
        gesture.pause();
        gesture.classList.remove('is-playing');
        if (gesture.currentTime) gesture.currentTime = 0;
      }
    }
  }
  gesture?.addEventListener('playing', () => {
    if (studiesActive) gesture.classList.add('is-playing');
  });
  gesture?.addEventListener('error', () => gesture.classList.remove('is-playing'));

  function paint(now) {
    frame = 0;
    if (!enabled) return;
    advance(now);
    const lower = Math.floor(beat), upper = Math.min(last, lower + 1);
    const t = beat - lower, mix = ease(t);
    const a = stops[lower], b = stops[upper];
    const palettePair = a === paletteTitle;
    const fadingFrom = palettePair || (a.img && b.img) ? 1 : 1 - mix;
    const fadingTo = palettePair ? ease(clamp((t - .30) / .70)) : mix;
    if (paletteTitle) {
      // Keep the displayed progress available to a later-loaded renderer or a
      // restored page, without creating a DOM mutation on every frame.
      const progress = clamp(beat);
      if (progress !== stage.paletteExitProgress) {
        stage.paletteExitProgress = progress;
        stage.onPaletteExitProgress?.(progress);
      }
    }
    const active = t < .5 ? a : b;
    if (active === studies) presentStudies(true);
    else if (studies !== a && (studies !== b || t === 0)) presentStudies(false);
    for (const stop of stops) {
      const alpha = stop === a ? fadingFrom : stop === b ? fadingTo : 0;
      if (alpha !== stop.alpha) {
        if (stop.alpha === undefined || (alpha > 0) !== (stop.alpha > 0)) {
          stop.card.style.visibility = alpha > 0 ? 'visible' : 'hidden';
        }
        stop.card.style.opacity = alpha;
        if (stop.focusInk) stop.card.style.setProperty('--ink-focus', (3.2 * (1 - alpha)) + 'px');
        stop.alpha = alpha;
      }
      const inactive = stop !== active;
      if (stop.card.inert !== inactive) stop.card.inert = inactive;
    }
    let granular = false;
    if (t > 0 && a.img && b.img) {
      if (renderer === undefined) prepare();
      if (renderer) {
        const left = plate(a), right = plate(b);
        if (left && right) granular = renderer.draw(left, right, t);
      }
    }
    const canvasVisibility = granular ? 'visible' : 'hidden';
    if (canvas.style.visibility !== canvasVisibility) canvas.style.visibility = canvasVisibility;
    if (controls.hidden !== !active.img) controls.hidden = !active.img;
    if (active.img && labelled !== active) {
      labelled = active;
      controls.style.setProperty('--still-aspect', active.card.style.getPropertyValue('--still-aspect'));
      controls.dataset.scene = active.id;
      caption.replaceChildren(active.label.cloneNode(true));
      detail.dataset.photo = active.button?.dataset.photo || active.img.getAttribute('src');
      detail.dataset.caption = active.button?.dataset.caption || active.label.textContent;
      detail.dataset.credit = active.button?.dataset.credit || '';
      detail.setAttribute('aria-label', '查看' + active.label.textContent + '全图');
    }
    if (active.img) {
      controls.style.opacity = ease(clamp((Math.abs(t - .5) * 2) / .96));
      if (t === 0) queueRenderer();
    }
    if (focusAfterTravel === active && t === 0) {
      if (document.activeElement === document.body || stage.contains(document.activeElement)) {
        const entry = active.img ? detail : active.card.querySelector('button, a[href]');
        entry?.focus({preventScroll:true});
      }
      focusAfterTravel = null;
    }
  }

  // Compile the photo shader on a still photograph, away from the opening fade.
  function queueRenderer() {
    if (prepareQueued || renderer !== undefined || location.protocol === 'file:') return;
    prepareQueued = true;
    const run = () => {
      prepareQueued = false;
      if (stops[Math.round(beat)].img) prepare();
    };
    if ('requestIdleCallback' in window) requestIdleCallback(run, {timeout:600});
    else setTimeout(run, 100);
  }
  function prepare() {
    if (!enabled || renderer !== undefined || location.protocol === 'file:') return;
    renderer = window.createDaliDissolve?.(canvas) || null;
    if (renderer) for (const stop of stops) if (stop.img) plate(stop);
    schedule();
  }
  function measure(restore = false) {
    if (!enabled) return;
    const nextUnit = markers.getBoundingClientRect().height / beats;
    const reference = stops.find(stop => stop.img)?.img;
    const radius = reference ? getComputedStyle(reference).borderTopLeftRadius : '';
    const size = [canvas.clientWidth, canvas.clientHeight, radius, devicePixelRatio].join('/');
    if (restore === true || unit !== nextUnit || size !== lastSize) previousTime = null;
    unit = nextUnit;
    if (size !== lastSize) {
      resetRenderer();
      lastSize = size;
    }
    schedule();
  }
  function configure(initial = false) {
    const useFilm = !reduced.matches && !compact?.matches && CSS.supports('position', 'sticky') && CSS.supports('height', '1svh');
    if (initial !== true && enabled === useFilm) return;
    let resume;
    if (initial !== true && track.getBoundingClientRect().top <= 1 && footer.getBoundingClientRect().top >= innerHeight - 1) {
      // Keep the current scene when its full-height stage becomes a normal
      // reading column, or when rebuilding that stage from the reading column.
      resume = enabled ? stops.find(stop => !stop.card.inert)
        : stops.find(stop => stop.card.getBoundingClientRect().bottom > 1);
    }
    enabled = useFilm;
    document.body.classList.toggle('is-film', enabled);
    if (enabled) track.append(markers);
    else markers.remove();
    for (const stop of stops) {
      const {card, marker, id} = stop;
      if (id) {
        const [from, to] = enabled ? [card, marker] : [marker, card];
        from.removeAttribute('id');
        to.id = id;
      }
      if (!enabled) {
        stop.alpha = undefined;
        card.inert = false;
        for (const property of ['visibility', 'opacity', '--ink-focus']) card.style.removeProperty(property);
      }
    }
    if (resume) {
      (enabled ? resume.marker : resume.card).scrollIntoView({behavior:'instant'});
    } else if (initial === true && location.hash && !restoringHistory) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView({behavior:'instant'});
    }
    if (enabled) {
      resetLines();
      measure(true);
      // The cards now share one stage. Set their visibility before this task
      // yields to the first browser paint, including on a deep-linked photo.
      cancelAnimationFrame(frame);
      paint(performance.now());
    } else {
      presentStudies(false);
      resetLines();
      resetRenderer();
      lastSize = '';
      controls.hidden = true;
      canvas.style.visibility = 'hidden';
    }
  }
  function turn(event) {
    if (!enabled || !['ArrowDown', 'ArrowUp'].includes(event.key) || event.defaultPrevented ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing ||
        event.target.isContentEditable || event.target.closest?.('input,textarea,select,[role="slider"]') ||
        document.querySelector('dialog[open]')) return;
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const raw = rawBeat();
    const atFooter = footer.getBoundingClientRect().top < innerHeight - 1 ||
      (keyStop === last + 1 && footer.contains(document.activeElement));
    if (raw < -.01 || (atFooter && step > 0)) return;
    const atKeyStop = keyStop !== null && Math.abs(raw - keyStop) * unit < 2;
    const from = atFooter ? last + 1 : atKeyStop ? keyStop : beat;
    const next = step > 0 ? Math.floor(from) + 1 : Math.ceil(from) - 1;
    if (next < 0) return;
    event.preventDefault();
    if (event.repeat) return;
    focusAfterTravel = null;
    travelTo(next);
  }
  function travelTo(next) {
    heldUntil = 0;
    if (previousTime === null) previousTime = performance.now();
    keyStop = next;
    if (next > last) {
      footer.scrollIntoView({block:'end', behavior:'instant'});
      footer.querySelector('a')?.focus({preventScroll:true});
    } else {
      if (footer.contains(document.activeElement)) document.activeElement.blur();
      window.scrollTo({top:window.scrollY + track.getBoundingClientRect().top + next * unit, behavior:'instant'});
    }
    schedule();
  }
  stage.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!enabled || !link || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
        link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const index = stops.findIndex(stop => '#' + stop.id === link.hash);
    if (index < 0) return;
    // Preserve the canonical anchor without the native jump resetting the
    // projector. Back/forward and a fresh deep link still restore immediately.
    if (location.hash !== link.hash) history.pushState(history.state, '', link.hash);
    event.preventDefault();
    focusAfterTravel = event.detail === 0 ? stops[index] : null;
    travelTo(index);
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-photo]');
    if (!button) return;
    const stop = stops.find(item => item.img && item.button?.dataset.photo === button.dataset.photo);
    const lettering = stop?.label || button.querySelector('[data-detail-title]');
    const title = document.querySelector('#detail[open] #detail-name');
    if (lettering && title) title.replaceChildren(lettering.cloneNode(true));
  });
  function settle() {
    if (!enabled || document.querySelector('dialog[open]')) return;
    const raw = rawBeat();
    if (raw <= 0 || raw >= last || Number.isInteger(destination(raw))) return;
    const next = direction > 0 ? Math.ceil(raw) : Math.floor(raw);
    window.scrollTo({top:window.scrollY + track.getBoundingClientRect().top + next * unit, behavior:'smooth'});
  }
  let settleTimer, touching = false;
  function afterIdle() {
    clearTimeout(settleTimer);
    if (!touching) settleTimer = setTimeout(settle, 180);
  }
  const nativeScrollEnd = 'onscrollend' in window;
  if (nativeScrollEnd) window.addEventListener('scrollend', settle);
  else for (const type of ['touchstart', 'touchend', 'touchcancel']) {
    window.addEventListener(type, event => {
      touching = event.touches.length > 0;
      afterIdle();
    }, {passive:true});
  }
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (y !== previousScroll) direction = Math.sign(y - previousScroll);
    previousScroll = y;
    if (!nativeScrollEnd) afterIdle();
    schedule();
  }, {passive:true});
  window.addEventListener('keydown', turn);
  window.addEventListener('resize', measure, {passive:true});
  window.addEventListener('pageshow', event => measure(event.persisted || restoringHistory));
  window.addEventListener('pagehide', () => presentStudies(false));
  document.addEventListener('visibilitychange', () => {
    if (!studiesActive) return;
    if (document.hidden) gesture?.pause();
    else playGesture();
  });
  window.addEventListener('hashchange', () => measure(true));
  reduced.addEventListener('change', configure);
  compact?.addEventListener('change', configure);
  for (const stop of stops) stop.img?.addEventListener('load', () => {
    if (enabled && renderer) plate(stop);
    schedule();
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    resetRenderer();
    renderer = null;
    canvas.style.visibility = 'hidden';
  });
  canvas.addEventListener('webglcontextrestored', () => { renderer = undefined; prepare(); });
  configure(true);
})();
