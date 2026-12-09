(() => {
  document.addEventListener('click', event => {
    const photo = event.target.closest('button[data-photo]');
    if (!photo || photo.closest('.film-shot')) return;
    const lettering = photo.closest('figure')?.querySelector('figcaption > .m-ink');
    const title = document.querySelector('#detail[open] #detail-name');
    if (lettering && title) title.replaceChildren(lettering.cloneNode(true));
  });

  const biography = document.querySelector('#artist-intro');
  const portrait = biography?.querySelector('.m-bio-portrait img');
  const next = biography?.querySelector('.m-bio-next[href="#stop-1"]');
  const detailPortrait = next?.querySelector('.m-bio-detail');
  const opening = document.querySelector('.prologue');
  const track = opening?.closest('.film-track');
  const stage = opening?.closest('.film-stage');
  const artwork = opening?.querySelector('.m-title-window');
  const enter = opening?.querySelector('.m-enter');
  if (!next || !portrait || !stage || !artwork || !enter || !window.gsap) return;

  function bindPaletteExit() {
    const palette = artwork.querySelector('.m-palette');
    if (!opening.hasAttribute('data-palette-exit') || !palette) return;
    let canvas = palette.querySelector('.m-palette-pigment');
    const title = opening.querySelector('.m-title-card');
    const works = [...(track.querySelector('.m-plates')?.querySelectorAll('.m-print img') || [])];
    const caption = gsap.timeline({paused:true})
      .fromTo(title, {opacity:1}, {opacity:0, duration:.32, ease:'sine.inOut'}, .025)
      .fromTo(enter, {filter:'opacity(100%)'}, {filter:'opacity(0%)', duration:.24, ease:'sine.inOut'}, 0);
    let primary, backup, selected, activeSurface, idle, initialized = false, disposed = false;
    let width = 0, height = 0, columns = 0;
    let progress = stage.paletteExitProgress || 0;
    let stayStatic = false;

    function draw() {
      if (progress === 0 || progress === 1) {
        if (activeSurface) {
          activeSurface.engine.draw(progress);
          activeSurface = null;
          palette.classList.remove('is-pigment-active');
        }
        stayStatic = false;
        if (selected && selected === primary && backup) {
          backup.engine.dispose();
          backup = null;
        } else if (selected && selected === backup && primary) {
          primary.canvas.removeEventListener('webglcontextlost', loseGPU);
          primary.engine.dispose();
          primary = null;
        }
        return;
      }
      if (activeSurface) {
        activeSurface.engine.draw(progress);
        return;
      }
      // Keep the first visible pigment field for subsequent returns as well.
      // Reversing an atlas pass must restore the very same grain positions.
      const surface = selected || (primary?.ready ? primary : backup?.ready ? backup : null);
      if (!surface) {
        if (progress > .22 && progress < .78) stayStatic = true;
        return;
      }
      if (stayStatic || !surface.engine.draw(progress)) return;
      selected = surface;
      if (canvas !== surface.canvas) {
        canvas.replaceWith(surface.canvas);
        canvas = surface.canvas;
      }
      activeSurface = surface;
      palette.classList.add('is-pigment-active');
    }
    function synchronize(value) {
      progress = value;
      caption.time(value);
      if (value > 0 && value < 1) prepare();
      draw();
    }
    // Read only the fully expanded title layout, never the portrait-sized
    // window as it opens. Each renderer reuses these buffers in both directions.
    function layout() {
      const box = palette.getBoundingClientRect();
      const count = Number(getComputedStyle(palette).getPropertyValue('--columns'));
      if (width === box.width && height === box.height && columns === count) return;
      width = box.width;
      height = box.height;
      columns = count;
      primary?.engine.layout(width, height, columns);
      backup?.engine.layout(width, height, columns);
      if (activeSurface) draw();
    }
    async function decodeWorks() {
      for (const image of works) {
        if (disposed) return;
        try { await image.decode(); } catch { /* The browser can still display its fallback. */ }
      }
    }
    function createSurface(factory, node) {
      if (!factory) return null;
      let engine;
      try { engine = factory(node); } catch { return null; }
      if (!engine) return null;
      const surface = {engine, canvas:node, ready:false};
      engine.layout(width, height, columns);
      Promise.resolve(engine.ready).then(available => {
        if (disposed || (surface !== primary && surface !== backup) || available === false) return;
        surface.ready = true;
        if (!activeSurface && (progress === 0 || progress === 1)) {
          // Submit the first pass before the visitor sees this canvas.
          engine.draw(.01);
          engine.draw(progress);
        }
        draw();
      }, () => {});
      return surface;
    }
    function loseGPU() {
      if (disposed) return;
      if (selected === primary) selected = null;
      if (activeSurface === primary) {
        activeSurface = null;
        palette.classList.remove('is-pigment-active');
      }
      primary?.engine.dispose();
      primary = null;
      if (!backup) backup = createSurface(window.createMorandiPigment2D, canvas.cloneNode(false));
      draw();
    }
    function initialize() {
      idle = null;
      if (disposed) return;
      initialized = true;
      decodeWorks();
      if (!canvas) return;
      primary = createSurface(window.createMorandiPigment, canvas);
      if (primary) primary.canvas.addEventListener('webglcontextlost', loseGPU, {once:true});
      // Prepare the small texture atlas alongside the asynchronous GPU probe;
      // the two contexts must live on different canvas elements.
      backup = createSurface(window.createMorandiPigment2D, canvas.cloneNode(false));
    }
    function prepare() {
      if (idle != null || initialized || !width || !height) return;
      idle = window.requestIdleCallback ? requestIdleCallback(initialize, {timeout:400}) : setTimeout(initialize, 16);
    }
    stage.onPaletteExitProgress = synchronize;
    layout();
    synchronize(progress);
    return {
      layout, prepare,
      disconnect() {
        disposed = true;
        if (idle != null) {
          if (window.cancelIdleCallback) cancelIdleCallback(idle);
          else clearTimeout(idle);
        }
        if (stage.onPaletteExitProgress === synchronize) delete stage.onPaletteExitProgress;
        primary?.canvas.removeEventListener('webglcontextlost', loseGPU);
        palette.classList.remove('is-pigment-active');
        primary?.engine.dispose();
        backup?.engine.dispose();
        if (canvas && initialized) canvas.replaceWith(canvas.cloneNode(false));
      }
    };
  }

  const filmMode = '(prefers-reduced-motion: no-preference) and (min-width:300px) and (min-height:280px)';
  gsap.matchMedia().add(filmMode, () => {
    if (!document.body.classList.contains('is-film')) return;
    document.body.classList.add('has-bio-transition');
    let height, width, bioHeight, start;
    let scrollTween, towardsTitle, previousShift, previousProgress;
    const listeners = new AbortController();
    const options = {signal:listeners.signal};
    const passive = {...options, passive:true};

    function measure() {
      height = stage.offsetHeight;
      width = stage.clientWidth;
      // Measure from the reading section to get the end-of-text position
      // without depending on today's scroll offset or the animated window.
      const section = biography.getBoundingClientRect();
      const original = portrait.getBoundingClientRect();
      const portraitTop = Math.min(0, height - section.height) + original.top - section.top;
      const visible = Math.min(height, portraitTop + original.height) - Math.max(0, portraitTop);
      const useDetail = Boolean(detailPortrait && visible < original.height / 4);
      biography.classList.toggle('needs-bio-detail', useDetail);
      bioHeight = biography.getBoundingClientRect().height;
      const pin = Math.min(0, height - bioHeight);
      biography.style.setProperty('--bio-pin-top', pin + 'px');
      const sectionTop = biography.getBoundingClientRect().top;
      const source = useDetail ? detailPortrait : portrait;
      const picture = source.getBoundingClientRect();
      start = {
        left:picture.left - stage.getBoundingClientRect().left,
        top:Math.max(-picture.height, pin + picture.top - sectionTop),
        width:picture.width,
        height:picture.height,
        radius:getComputedStyle(source).borderTopLeftRadius
      };
      // Native focus and scrollIntoViewIfNeeded center offscreen links. Keep
      // this one in the last readable screen, before its crossfade begins.
      const link = next.getBoundingClientRect();
      const center = pin + link.top - sectionTop + link.height / 2;
      next.style.scrollMarginTop = bioHeight > height ? Math.max(0, 2 * center - height + 2) + 'px' : '';
    }
    measure();
    const paletteExit = bindPaletteExit();
    const transition = gsap.timeline({paused:true});
    transition
      .fromTo(biography, {autoAlpha:1}, {autoAlpha:0, duration:.36, ease:'sine.inOut'}, 0)
      .fromTo(artwork, {
        left:() => start.left, top:() => start.top,
        width:() => start.width, height:() => start.height, borderRadius:() => start.radius
      }, {
        left:0, top:0, width:() => width, height:() => height, borderRadius:0,
        duration:.68, ease:'power1.inOut'
      }, .18)
      .fromTo(opening.querySelector('.m-title-scrim'), {opacity:0},
        {opacity:1, duration:.36, ease:'sine.inOut'}, .55)
      .fromTo(opening.querySelectorAll('[data-m-intro]'), {opacity:0, y:7},
        {opacity:1, y:0, duration:.21, stagger:.055, ease:'power2.out'}, .62)
      .fromTo(enter, {opacity:0}, {opacity:1, duration:.16, ease:'sine.out'}, .84);
    function render() {
      const top = track.getBoundingClientRect().top;
      const progress = top <= 1 ? 1 : gsap.utils.clamp(0, 1, 1 - top / height);
      const shift = Math.round(Math.min(height, Math.max(0, top)) * devicePixelRatio) / devicePixelRatio;
      if (top > -height * 2) paletteExit?.prepare();
      if (shift !== previousShift) {
        stage.style.translate = shift ? '0 ' + (-shift) + 'px' : '';
        previousShift = shift;
      }
      if (progress === previousProgress) return;
      transition.progress(progress);
      if (biography.inert !== (progress >= .36)) biography.inert = progress >= .36;
      if (stage.inert !== (progress < .62)) stage.inert = progress < .62;
      previousProgress = progress;
    }
    function resize() {
      measure();
      // Read the final palette size before returning the playhead to the
      // current reading position, including when the title is still offscreen.
      transition.invalidate().progress(1);
      paletteExit?.layout();
      transition.progress(0);
      previousProgress = undefined;
      render();
    }
    const sizes = new ResizeObserver(resize);
    [biography, portrait, stage].forEach(element => sizes.observe(element));

    function interrupt() {
      scrollTween?.kill();
      scrollTween = null;
    }
    function travel(forward, focus) {
      if (scrollTween && towardsTitle === forward) return;
      interrupt();
      towardsTitle = forward;
      const hash = forward ? next.hash : '#' + biography.id;
      if (location.hash !== hash) history.pushState(history.state, '', hash);
      const position = {fraction:0};
      const origin = window.scrollY;
      // Recalculate the destination while travelling so a resizing viewport or
      // a late line wrap cannot leave the reading position between sections.
      function destination() {
        return track.getBoundingClientRect().top + window.scrollY - (forward ? 0 : bioHeight);
      }
      const distance = Math.abs(destination() - origin);
      scrollTween = gsap.to(position, {
        fraction:1, duration:1.85 * Math.min(1, Math.max(.12, distance / height)),
        ease:'sine.inOut',
        onUpdate() {
          window.scrollTo({top:origin + (destination() - origin) * position.fraction, behavior:'instant'});
          render();
        },
        onComplete() {
          scrollTween = null;
          if (!focus) return;
          const element = forward ? enter : biography.querySelector('h2') || biography;
          if (!forward) element.tabIndex = -1;
          element.focus({preventScroll:true});
        }
      });
    }

    next.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      travel(true, event.detail === 0);
    }, options);
    window.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target.isContentEditable || event.target.closest?.('input,textarea,select,[role="slider"]') ||
          document.querySelector('dialog[open]')) return;
      const top = track.getBoundingClientRect().top;
      const forward = event.key === 'ArrowDown';
      const back = event.key === 'ArrowUp';
      const atTurn = top <= height + 1 && top > 2;
      const titleParked = !paletteExit || (stage.paletteExitProgress === 0 && Math.abs(top) <= 2);
      const atTitle = top <= 2 && titleParked && !opening.inert && opening.style.opacity === '1';
      if (back && paletteExit && Math.abs(top) <= 2 && !titleParked) {
        event.preventDefault();
        return;
      }
      if (forward && atTitle && towardsTitle && scrollTween) {
        interrupt();
        return;
      }
      if (!(forward && (atTurn || scrollTween)) && !(back && ((atTurn && top < height - 1) || atTitle || scrollTween))) {
        if (['Home','End','PageUp','PageDown',' '].includes(event.key)) interrupt();
        return;
      }
      event.preventDefault();
      if (!event.repeat) travel(forward, true);
    }, {...options, capture:true});
    window.addEventListener('scroll', render, passive);
    for (const type of ['wheel','touchstart','pointerdown','popstate','hashchange','pagehide']) {
      window.addEventListener(type, interrupt, passive);
    }
    window.addEventListener('pageshow', render, options);
    render();

    return () => {
      interrupt();
      listeners.abort();
      sizes.disconnect();
      paletteExit?.disconnect();
      biography.inert = false;
      stage.inert = false;
      stage.style.removeProperty('translate');
      biography.style.removeProperty('--bio-pin-top');
      biography.classList.remove('needs-bio-detail');
      next.style.removeProperty('scroll-margin-top');
      document.body.classList.remove('has-bio-transition');
    };
  });
})();
