const root = document.documentElement;
const brandAnchors = new Set(['#brand-entry', '#work-vasari', '#work-dooka', '#work-netease', '#work-babycare']);

function syncMode() {
  const wasBrand = root.dataset.guideMode === 'brand';
  const brand = brandAnchors.has(location.hash);
  root.dataset.guideMode = brand ? 'brand' : 'guide';
  if (brand === wasBrand) return;
  const target = document.getElementById(location.hash.slice(1));
  target?.scrollIntoView({block: 'start', behavior: 'instant'});
  if (!brand && location.hash === '#works') {
    document.getElementById('chapter-brand')?.focus({preventScroll: true});
  }
}

function mountGuide() {
  const works = document.getElementById('works');
  const buttons = works?.querySelector('.works-chapters');
  if (!buttons) return;
  const links = [...buttons.querySelectorAll('a')];
  const home = document.getElementById('home');
  const scene = home?.querySelector('.hero-sticky');
  const career = scene?.querySelector('.experience-copy');
  const heading = works.querySelector('#works-heading');
  heading.tabIndex = -1;
  let scheduled = false;
  let motionFrame = 0;
  let motionDirection = 0;
  let currentProgress = 0;
  let returnTouch = null;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function positionGuide() {
    scheduled = false;
    const running = root.dataset.guideMode === 'guide' && scene?.dataset.scene === '2' &&
      scene.getAttribute('aria-busy') === 'false';
    const stageHeight = running ? scene.offsetHeight : 0;
    const distance = stageHeight ? Math.max(0, works.getBoundingClientRect().top) : 0;
    const progress = stageHeight ? clamp(1 - distance / stageHeight) : 0;
    const careerHeading = running ? career?.querySelector('h2') : null;
    const previousLift = Number.parseFloat(home.style.getPropertyValue('--guide-career-lift')) || 0;
    const headingTop = careerHeading
      ? careerHeading.getBoundingClientRect().top - scene.getBoundingClientRect().top - previousLift : null;
    currentProgress = progress;
    const blend = smooth(.035, .89, progress);
    const outgoing = clamp(blend * 1.12);
    const incoming = clamp((blend - .13) / .87);
    const guideVisible = incoming >= .74;
    const careerHidden = outgoing >= .999;
    home?.toggleAttribute('data-guide-flow', running);
    home?.toggleAttribute('data-guide-copy-hidden', running && careerHidden);
    if (career) {
      career.inert = running && careerHidden;
      home.style.setProperty('--guide-career-opacity', 1 - outgoing);
      home.style.setProperty('--guide-career-lift', (reducedMotion.matches ? 0 : -12 * outgoing) + 'px');
    }
    if (running) {
      if (headingTop !== null) {
        works.style.setProperty('--guide-copy-top', Math.max(64, headingTop) + 'px');
      }
      works.style.setProperty('--guide-lag', distance + 'px');
      works.style.setProperty('--guide-opacity', incoming);
      works.style.setProperty('--guide-enter-lift', (reducedMotion.matches ? 0 : 14 * (1 - incoming)) + 'px');
    }
    works.toggleAttribute('data-guide-linked', running && guideVisible);
    buttons.inert = running && !guideVisible;
  }

  function clamp(value) {
    return Math.max(0, Math.min(1, value));
  }
  function smooth(start, end, value) {
    const t = clamp((value - start) / (end - start));
    return t * t * (3 - 2 * t);
  }
  function stopMotion() {
    cancelAnimationFrame(motionFrame);
    motionFrame = 0;
    motionDirection = 0;
  }
  function enterGuide(direction = 1, instant = reducedMotion.matches) {
    stopMotion();
    motionDirection = direction;
    motionFrame = requestAnimationFrame(time => {
      const from = window.scrollY;
      const inset = Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
      const to = direction > 0
        ? Math.round(from + works.getBoundingClientRect().top - inset)
        : Math.round(from + home.getBoundingClientRect().top);
      const duration = instant || Math.abs(to - from) < 2 ? 0 : direction > 0 ? 840 : 620;
      function animate(now) {
        const t = duration ? clamp((now - time) / duration) : 1;
        const progress = smooth(0, 1, t);
        window.scrollTo({top:from + (to - from) * progress, behavior:'instant'});
        positionGuide();
        if (t < 1) motionFrame = requestAnimationFrame(animate);
        else stopMotion();
      }
      animate(time);
    });
  }
  window.portfolioEnterGuide = instant => {
    if (root.dataset.guideMode !== 'guide') return false;
    enterGuide(1, instant || reducedMotion.matches);
    return true;
  };
  function atGuide() {
    return root.dataset.guideMode === 'guide' && currentProgress >= .90 &&
      scene?.dataset.scene === '2' && works.getBoundingClientRect().top >= -24;
  }
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || event.deltaY === 0) return;
    if (!motionDirection && !(event.deltaY < -5 && atGuide())) return;
    event.preventDefault();
    if (motionDirection >= 0 && event.deltaY < -5) enterGuide(-1);
    else if (motionDirection === -1 && event.deltaY > 5) enterGuide(1);
  }, {capture:true, passive:false});

  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest('input,textarea,select,[contenteditable]') ||
        !['ArrowUp','PageUp'].includes(event.key) || !(motionDirection === 1 || atGuide())) return;
    event.preventDefault();
    event.stopPropagation();
    enterGuide(-1);
  }, {capture:true});

  window.addEventListener('touchstart', event => {
    const touch = event.touches.length === 1 && event.touches[0];
    returnTouch = touch && (atGuide() || motionDirection === 1) ? {x:touch.clientX,y:touch.clientY} : null;
  }, {capture:true, passive:true});
  window.addEventListener('touchmove', event => {
    if (!returnTouch || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dy = touch.clientY - returnTouch.y;
    if (Math.abs(dy) <= Math.max(8, Math.abs(touch.clientX - returnTouch.x))) return;
    returnTouch = null;
    if (dy <= 0) return;
    if (event.cancelable) event.preventDefault();
    enterGuide(-1);
  }, {capture:true, passive:false});
  window.addEventListener('hashchange', stopMotion);
  window.addEventListener('pagehide', stopMotion);

  function requestGuidePosition() {
    if (scheduled || motionDirection) return;
    scheduled = true;
    requestAnimationFrame(positionGuide);
  }
  window.addEventListener('scroll', requestGuidePosition, {passive: true});
  window.addEventListener('resize', requestGuidePosition);
  window.addEventListener('hashchange', requestGuidePosition);
  window.addEventListener('pageshow', requestGuidePosition);
  if (scene) {
    const sceneChanges = new MutationObserver(requestGuidePosition);
    sceneChanges.observe(scene, {attributes: true, attributeFilter: ['data-scene', 'aria-busy']});
  }

  function light(index) {
    buttons.style.setProperty('--guide-active', index);
    buttons.setAttribute('data-guide-lit', '');
  }
  function rest() {
    const index = links.findIndex(link => link.matches(':focus-visible'));
    if (index < 0) buttons.removeAttribute('data-guide-lit');
    else light(index);
  }

  links.forEach((link, index) => {
    link.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch') light(index);
    });
    link.addEventListener('focus', () => light(index));
  });
  buttons.addEventListener('pointerleave', rest);
  buttons.addEventListener('focusout', () => requestAnimationFrame(rest));
  syncMode();
  positionGuide();

  function addBrandReturn() {
    const brand = works.querySelector('#brand-entry');
    if (!brand) return false;
    const returnLink = document.createElement('a');
    returnLink.className = 'guide-brand-return';
    returnLink.href = '#works';
    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '←';
    returnLink.append(arrow, '返回精选作品');
    brand.prepend(returnLink);
    return true;
  }
  if (!addBrandReturn()) {
    const observer = new MutationObserver(() => {
      if (addBrandReturn()) observer.disconnect();
    });
    observer.observe(works, {childList: true});
  }
}

syncMode();
window.addEventListener('hashchange', syncMode);
window.addEventListener('pageshow', syncMode);
if (window.portfolioWorksMounted) mountGuide();
else window.addEventListener('portfolio:works-mounted', mountGuide, {once: true});
