/* Two directions of the same camera pass. Each file contains the original
   room, lighting and changing optical focus at 139 positions, sampled at 60 Hz. */
(() => {
  'use strict';
  const clipLength = 138 / 60;
  const referenceFocal = .88 * 1024;
  const smooth = t => t * t * (3 - 2 * t);
  const source = new URL('assets/', document.currentScript.src);

  function filmTime(position) {
    // Invert the original ease so a reversal starts at the displayed pose.
    let lo = 0, hi = 1;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (smooth(mid) < position) lo = mid;
      else hi = mid;
    }
    return clipLength * (lo + hi) / 2;
  }

  window.createGalleryEntrance = (viewport, world) => {
    const clips = [];
    let scale = 1, current = null, screen = null, generation = 0;
    const broken = new Set();

    function sizeClip(video) {
      video.style.width = (2304 * scale) + 'px';
      video.style.height = (1024 * scale) + 'px';
    }
    function prepare() {
      if (clips.length) return;
      for (const direction of ['reverse', 'forward']) {
        const video = document.createElement('video');
        video.className = 'entrance-film';
        video.setAttribute('aria-hidden', 'true');
        video.setAttribute('playsinline', '');
        video.disablePictureInPicture = true;
        video.muted = video.defaultMuted = true;
        video.preload = 'auto';
        video.src = new URL('sculpture-walk-' + direction + '.mp4?v=srgb1', source).href;
        sizeClip(video);
        viewport.append(video);
        clips.push(video);
      }
    }
    function setFocal(focal) {
      scale = focal / referenceFocal;
      clips.forEach(sizeClip);
    }
    function show(video) {
      if (screen !== video) {
        video.classList.add('on-screen');
        if (screen) screen.classList.remove('on-screen');
        screen = video;
      }
      world.style.visibility = 'hidden';
    }
    function reveal() {
      world.style.visibility = '';
      if (screen) screen.classList.remove('on-screen');
      screen = null;
    }
    function cancel(keepPicture = false) {
      generation++;
      if (current) {
        const v = current.video;
        v.pause();
        clearTimeout(current.timer);
        if (current.callback !== undefined && v.cancelVideoFrameCallback) {
          v.cancelVideoFrameCallback(current.callback);
        }
        v.onended = v.onerror = v.ontimeupdate = v.onwaiting = v.onstalled = null;
        current = null;
      }
      if (!keepPicture) reveal();
    }
    function play(from, to, report, done, failed) {
      prepare();
      const video = clips[to];
      if (!video.canPlayType('video/mp4') || video.error || broken.has(video)) return false;
      const id = generation;
      const start = filmTime(to === 1 ? from : 1 - from);
      const run = {video, position: from};
      current = run;
      const valid = () => id === generation && current === run;
      const fail = () => {
        if (!valid()) return;
        if (video.error) broken.add(video);
        cancel();
        failed(run.position);
      };
      const finish = () => {
        if (!valid()) return;
        run.position = to;
        cancel(true);
        // Paint the exact parked camera behind the final opaque video frame.
        // Uncover it after paint, including when another navigation interrupts.
        const parked = generation;
        world.style.visibility = '';
        done();
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (parked === generation) reveal();
        }));
      };
      function watchProgress() {
        clearTimeout(run.timer);
        // A local clip can stall after its first frame as well as during seek.
        // Resume from the last presented pose using the interactive camera.
        run.timer = setTimeout(fail, 1100);
      }
      const tick = time => {
        if (!valid() || video.seeking || video.readyState < 2 || time < start - .023) return;
        show(video);
        if (time <= (run.lastTime ?? -1)) return;
        run.lastTime = time;
        watchProgress();
        const f = smooth(Math.min(1, Math.max(0, time / clipLength)));
        run.position = to === 1 ? f : 1 - f;
        report(run.position);
      };
      const onFrame = (_, metadata) => {
        if (!valid()) return;
        tick(metadata.mediaTime);
        run.callback = video.requestVideoFrameCallback(onFrame);
      };
      if (video.requestVideoFrameCallback) run.callback = video.requestVideoFrameCallback(onFrame);
      video.ontimeupdate = () => tick(video.currentTime);
      video.onended = finish;
      video.onerror = fail;
      video.onwaiting = video.onstalled = watchProgress;
      watchProgress();
      // Fast-start or file:// playback can start at zero before metadata
      // arrives. Browsers retain this default start position across load().
      try {
        video.currentTime = start < .001 ? 0 : start;
        video.play().catch(fail);
      } catch (_) { fail(); }
      return true;
    }
    return {prepare, setFocal, cancel, play};
  };
})();
