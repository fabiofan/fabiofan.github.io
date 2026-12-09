// Keep the accepted brand chapter independent of the React-rendered shell.
const worksAnchor = /^work-(vasari|dooka|netease|babycare|curation|vibe|art)$/;

function enableBrandMotion(chapter) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  for (const video of chapter.querySelectorAll('.vasari-foil video')) {
    const link = video.closest('a');
    let engaged = false;
    function start() {
      if (engaged || reducedMotion.matches) return;
      engaged = true;
      video.currentTime = 0;
      video.play().catch(() => { if (video.paused) delete link.dataset.playing; });
    }
    function stop() {
      engaged = false;
      delete link.dataset.playing;
      video.pause();
    }
    link.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') start(); });
    link.addEventListener('pointerleave', stop);
    link.addEventListener('focus', () => { if (link.matches(':focus-visible')) start(); });
    link.addEventListener('blur', stop);
    video.addEventListener('playing', () => { if (engaged) link.dataset.playing = ''; });
    video.addEventListener('ended', () => { delete link.dataset.playing; });
    video.addEventListener('error', stop);
    reducedMotion.addEventListener('change', stop);
    window.addEventListener('pagehide', stop);
  }
}


function rememberWork(event) {
  const link = event.currentTarget;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const visit = { id: link.id, top: link.getBoundingClientRect().top,
    width: window.innerWidth, height: window.innerHeight, keyboard: event.detail === 0 };
  history.replaceState({ ...history.state, brandVisit: visit }, '', '#' + visit.id);
  try {
    sessionStorage.setItem('brand-visit:' + visit.id, JSON.stringify(visit));
  } catch { /* The anchor still works with storage disabled. */ }
}

function restoreWork(works) {
  const id = location.hash.slice(1);
  if (id !== 'brand-entry' && !worksAnchor.test(id)) return;
  const target = works.querySelector('#' + id);
  if (!target) return;
  let visit = history.state?.brandVisit;
  const returning = new URLSearchParams(location.search).get('return');
  if (returning === 'brand' || returning === 'portfolio') {
    try { visit = JSON.parse(sessionStorage.getItem('brand-visit:' + id)); } catch { /* Anchor fallback. */ }
  }
  const matchingViewport = visit?.id === id && visit.width === innerWidth &&
    Math.abs(visit.height - innerHeight) < 100;
  if (document.documentElement.dataset.guideMode === 'guide' && target.closest('.works-chapters')) {
    const scrollInset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const directoryTop = window.scrollY + works.getBoundingClientRect().top - scrollInset;
    const savedTop = matchingViewport
      ? window.scrollY + target.getBoundingClientRect().top - visit.top
      : directoryTop;
    window.scrollTo({ top: Math.max(directoryTop, savedTop), behavior: 'instant' });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (location.hash === '#' + id && works.hasAttribute('data-guide-linked')) {
        target.focus({ preventScroll: true });
      }
    }));
    return;
  }
  if (target.matches('.brand-gallery > a[href$="/展示.html"]') && !visit?.keyboard && !target.hasAttribute('data-restored-focus')) {
    target.setAttribute('data-restored-focus', '');
    target.addEventListener('blur', () => target.removeAttribute('data-restored-focus'), { once: true });
  }
  target.focus({ preventScroll: true });
  if (matchingViewport) {
    const y = window.scrollY + target.getBoundingClientRect().top - visit.top;
    window.scrollTo({ top: y, behavior: 'instant' });
  } else {
    target.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
}

function restoreOnLoad(works) {
  const hash = location.hash;
  if (hash !== '#brand-entry' && !worksAnchor.test(hash.slice(1))) return;
  const root = document.documentElement;
  const anchor = root.style.overflowAnchor;
  restoreWork(works);

  // Let the chapter below the directory settle without the browser anchoring
  // the shortened, pre-hydration page to its former footer.
  root.style.overflowAnchor = 'none';
  const pending = new AbortController();
  function finish(restore) {
    if (pending.signal.aborted) return;
    if (restore && location.hash === hash) restoreWork(works);
    root.style.overflowAnchor = anchor;
    pending.abort();
  }
  for (const gesture of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(gesture, () => finish(false), { passive: true, signal: pending.signal });
  }
  const settle = () => requestAnimationFrame(() => requestAnimationFrame(() => finish(true)));
  if (document.readyState === 'complete') settle();
  else window.addEventListener('load', settle, { once: true, signal: pending.signal });
}

async function mountBrand() {
  const works = document.getElementById('works');
  const directory = works?.querySelector('.works-chapters');
  if (!directory || document.getElementById('brand-entry')) return;
  for (const link of directory.querySelectorAll('a[id^="work-"]')) {
    link.addEventListener('click', rememberWork);
  }
  const response = await fetch(new URL('./entry.html', import.meta.url));
  if (!response.ok) throw new Error('品牌入口载入失败');
  const fragment = new DOMParser().parseFromString(await response.text(), 'text/html');
  const chapter = fragment.getElementById('brand-entry');
  if (!chapter) return;

  chapter.tabIndex = -1;
  directory.after(chapter);
  works.classList.add('has-brand-chapter');
  enableBrandMotion(chapter);
  for (const banner of chapter.querySelectorAll('.brand-gallery > a')) {
    banner.addEventListener('click', rememberWork);
  }
  const effects = [
    import('./vasari-light.js').then(({mountVasariLight}) => mountVasariLight(chapter)),
    import('./dooka-gaze.js').then(({mountDookaGaze}) => mountDookaGaze(chapter.querySelector('#work-dooka')))
  ];
  for (const effect of effects) effect.catch(error => console.error('品牌横幅动效载入失败', error));

  // Standalone chapters return without a fragment so the browser doesn't
  // jump before this page has the height needed to restore the saved position.
  const request = new URLSearchParams(location.search);
  const destination = request.get('work');
  if (!location.hash && request.get('return') === 'portfolio' &&
      ['work-curation', 'work-vibe', 'work-art'].includes(destination)) {
    history.replaceState(history.state, '', '/?return=portfolio#' + destination);
  }
  // The installed chapter provides the scrollable space below the directory.
  if (location.hash === '#works') works.scrollIntoView({ behavior: 'instant', block: 'start' });
  else restoreOnLoad(works);
  window.addEventListener('hashchange', () => restoreWork(works));
  window.addEventListener('pageshow', event => { if (event.persisted) restoreWork(works); });
}

function start() {
  mountBrand().catch(error => console.error(error));
}

if (window.portfolioWorksMounted) start();
else window.addEventListener('portfolio:works-mounted', start, { once: true });
