(() => {
  const stage = document.querySelector('.paper-stage');
  const paper = stage.querySelector('.camera');
  const skip = stage.querySelector('.skip-film');
  const reference = new URLSearchParams(location.search).get('frame');

  // Both reference frames use the real destination geometry, at the same camera position.
  if (reference === 'open' || reference === 'gathered') {
    stage.dataset.reference = '';
    stage.dataset.state = reference;
    return;
  }
  // Only actual pointer travel changes the chosen fold. Rotating a leaf under
  // a stationary cursor must not trigger a second fold via a boundary event.
  const releasePull = () => { delete stage.dataset.pull; };
  stage.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || stage.hasAttribute('data-film-active')) return;
    const leaf = event.target.closest('.leaf');
    if (leaf) stage.dataset.pull = leaf.id;
    else releasePull();
  });
  stage.addEventListener('pointerleave', releasePull);
  stage.addEventListener('pointercancel', releasePull);
  stage.addEventListener('focusin', event => {
    if (event.target.matches('.leaf:focus-visible')) stage.dataset.pull = event.target.id;
  });
  stage.addEventListener('focusout', releasePull);
  window.addEventListener('pagehide', releasePull);

  const returnedTo = () => {
    const leaf = document.getElementById(location.hash.slice(1));
    return leaf?.matches('.leaf') ? leaf : null;
  };
  const restoreFocus = () => {
    returnedTo()?.focus({ preventScroll:true });
    releasePull();
  };
  if (returnedTo()) {
    restoreFocus();
    return;
  }
  const file = matchMedia('(max-width: 720px)').matches && stage.dataset.filmCompact
    ? stage.dataset.filmCompact : stage.dataset.film;
  if (!file) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const navigation = performance.getEntriesByType('navigation')[0];
  if (reduced.matches || navigation?.type === 'back_forward' || navigator.connection?.saveData) return;

  const film = document.createElement('video');
  film.className = 'opening-film';
  film.muted = true;
  film.playsInline = true;
  film.preload = 'auto';
  film.hidden = true;
  film.setAttribute('aria-hidden', 'true');
  film.tabIndex = -1;
  stage.insertBefore(film, skip);

  // Measured from the encoded Seedance fold: [24 fps frame, left %, right %].
  // Interpolating these samples stays within 0.3° of either filmed hinge.
  const motion = [
    [0,0,0], [2,5,.9], [4,13.4,2.6], [10,47.1,9.9], [12,56.9,12.5],
    [13,60.9,13.8], [14,64.5,15.2], [16,69.9,18.4], [19,74.4,25.4],
    [23,76.3,39.8], [29,76.5,63.4], [32,76.5,73.1], [35,76.5,80.7],
    [37,76.5,84.2], [41,76.5,88.6], [45,76.5,89.9], [65,76.5,90],
    [69,77.3,90.1], [72,79.5,90.9], [74,82,91.8], [83,95.8,96.5],
    [88,99.6,99.1], [93,100,100]
  ];
  let presentedFrame;
  let frameCallback;
  function rememberFrame(now, metadata) {
    presentedFrame = Math.round(metadata.mediaTime * 24);
    frameCallback = film.requestVideoFrameCallback(rememberFrame);
  }
  const filmPoseProperties = ['--center-yaw','--left-hinge','--right-hinge','--shadow-left','--shadow-width'];
  function applyFilmPose() {
    const frame = Math.min(93, presentedFrame ?? Math.floor(film.currentTime * 24));
    const index = motion.findIndex(sample => sample[0] >= frame);
    const a = motion[Math.max(0,index-1)], b = motion[index];
    const blend = b[0] === a[0] ? 0 : (frame-a[0])/(b[0]-a[0]);
    const left = (a[1]+blend*(b[1]-a[1]))/100;
    const right = (a[2]+blend*(b[2]-a[2]))/100;
    const center = (left+right)/2;
    stage.style.setProperty('--center-yaw', (-46+20*center)+'deg');
    stage.style.setProperty('--left-hinge', (105-43*left)+'deg');
    stage.style.setProperty('--right-hinge', (105-43*right)+'deg');
    stage.style.setProperty('--shadow-left', (24-10*center)+'%');
    stage.style.setProperty('--shadow-width', (50+21*center)+'%');
  }
  function clearFilmPose() {
    for (const property of filmPoseProperties) stage.style.removeProperty(property);
  }
  function pickMovingLeaf(event) {
    if (event.pointerType !== 'mouse' || event.buttons || film.hidden || skip.contains(event.target)) return;
    // Hit-test the actual moving sheet. The film is pointer-transparent and
    // the links otherwise stay inert during playback.
    applyFilmPose();
    paper.inert = false;
    const hit = document.elementFromPoint(event.clientX,event.clientY)?.closest('.leaf');
    if (hit && paper.contains(hit)) {
      finish(hit.id);
    } else {
      paper.inert = true;
      clearFilmPose();
    }
  }

  const download = new AbortController();
  let mediaUrl;
  let finished = false;
  let watchdog;
  let lastTime = -1;
  function armWatchdog(delay) {
    clearTimeout(watchdog);
    watchdog = setTimeout(finish, delay);
  }
  function finish(pickedId) {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    download.abort();
    stage.removeEventListener('pointermove', pickMovingLeaf);
    if (frameCallback !== undefined) film.cancelVideoFrameCallback(frameCallback);
    const restoreKeyboard = document.activeElement === skip;
    if (pickedId) stage.dataset.pull = pickedId;
    delete stage.dataset.filmActive;
    stage.dataset.state = 'open';
    paper.inert = false;
    clearFilmPose();
    skip.hidden = true;
    if (restoreKeyboard) stage.querySelector('.leaf').focus({ preventScroll:true });
    // The verified film ends on the same framing as the links underneath.
    film.pause();
    film.removeAttribute('src');
    film.load();
    film.remove();
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    if (!pickedId && !restoreKeyboard && matchMedia('(hover:hover) and (pointer:fine)').matches) {
      requestAnimationFrame(() => {
        const hovered = stage.querySelector('.leaf:hover');
        if (hovered) stage.dataset.pull = hovered.id;
      });
    }
  }
  stage.dataset.state = 'gathered';
  stage.dataset.filmActive = '';
  paper.inert = true;
  skip.hidden = false;
  stage.addEventListener('pointermove', pickMovingLeaf);
  if (film.requestVideoFrameCallback) frameCallback = film.requestVideoFrameCallback(rememberFrame);
  skip.addEventListener('click', () => finish());
  film.addEventListener('playing', () => {
    if (finished) return;
    film.hidden = false;
    stage.dataset.state = 'open';
    armWatchdog(3500);
  });
  film.addEventListener('timeupdate', () => {
    if (film.hidden || film.currentTime <= lastTime) return;
    lastTime = film.currentTime;
    armWatchdog(3500);
  });
  film.addEventListener('ended', () => finish());
  film.addEventListener('error', () => finish());
  reduced.addEventListener('change', event => { if (event.matches) finish(); });
  window.addEventListener('pageshow', event => { if (event.persisted) finish(); });
  window.addEventListener('hashchange', () => { if (returnedTo()) { finish(); restoreFocus(); } });
  // Keep the first folded pose while the small file downloads. Decode a local
  // copy so network pauses cannot replace the approved movement mid-fold.
  armWatchdog(11000);
  fetch(file, { signal:download.signal, priority:'high' })
    .then(response => {
      if (!response.ok) throw new Error('Opening film unavailable');
      return response.blob();
    })
    .then(blob => {
      if (finished) return;
      mediaUrl = URL.createObjectURL(blob);
      film.src = mediaUrl;
      armWatchdog(3500);
      return film.play();
    })
    .catch(() => finish());
})();
