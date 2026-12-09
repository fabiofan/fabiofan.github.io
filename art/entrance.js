/* Two directions of the same camera pass. Each file contains the original
   room, lighting and changing optical focus at 139 positions, sampled at 60 Hz. */
(() => {
  'use strict';
  const clipLength = 138 / 60;
  const referenceFocal = .88 * 1024;
  const smooth = t => t * t * (3 - 2 * t);
  const source = new URL('assets/', document.currentScript.src);
  const directions = ['reverse', 'forward'];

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
    const clips = new Map();
    let scale = 1, current = null, screen = null, generation = 0;

    function sizeClip(video) {
      video.style.width = (2304 * scale) + 'px';
      video.style.height = (1024 * scale) + 'px';
    }
    function prepare(to) {
      if (clips.has(to)) return clips.get(to);
      const video = document.createElement('video');
      video.className = 'entrance-film';
      video.setAttribute('aria-hidden', 'true');
      video.setAttribute('playsinline', '');
      video.disablePictureInPicture = true;
      video.muted = video.defaultMuted = true;
      video.preload = 'auto';
      sizeClip(video);
      viewport.append(video);
      const clip = {video, broken: !video.canPlayType('video/mp4')};
      clips.set(to, clip);

      if (!clip.broken) {
        const url = new URL('sculpture-walk-' + directions[to] + '.mp4?v=web-1', source);
        // Load the current direction before the gallery's image requests.
        // Playing a local copy keeps a network pause from interrupting the pan.
        const download = new AbortController();
        const downloadTimeout = setTimeout(() => download.abort(), 18000);
        clip.ready = fetch(url, {signal: download.signal, priority: 'high'})
          .then(response => {
            if (!response.ok) throw new Error('Gallery walk unavailable');
            return response.blob();
          })
          .then(blob => {
            video.src = URL.createObjectURL(blob);
            return true;
          })
          .catch(() => {
            clips.delete(to);
            video.remove();
            return false;
          })
          .finally(() => clearTimeout(downloadTimeout));
      }
      return clip;
    }
    function setFocal(focal) {
      scale = focal / referenceFocal;
      clips.forEach(({video}) => sizeClip(video));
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
        v.onended = v.onerror = v.ontimeupdate = null;
        current = null;
      }
      if (!keepPicture) reveal();
    }
    function play(from, to, report, done, failed) {
      const clip = prepare(to);
      const {video} = clip;
      if (video.error || clip.broken) return false;
      const id = generation;
      const start = filmTime(to === 1 ? from : 1 - from);
      const run = {video, position: from};
      current = run;
      const valid = () => id === generation && current === run;
      const fail = () => {
        if (!valid()) return;
        if (video.error) clip.broken = true;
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
      function watchProgress(delay = 3500) {
        clearTimeout(run.timer);
        run.timer = setTimeout(fail, delay);
      }
      const tick = time => {
        if (!valid() || video.seeking || video.readyState < 2 || time < start - .023) return;
        show(video);
        if (time <= (run.lastTime ?? -1)) return;
        if (run.lastTime === undefined) prepare(1 - to);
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
      function startVideo() {
        if (video.requestVideoFrameCallback) run.callback = video.requestVideoFrameCallback(onFrame);
        video.ontimeupdate = () => tick(video.currentTime);
        video.onended = finish;
        video.onerror = fail;
        watchProgress();
        // An interrupted walk reverses at the position already shown.
        try {
          video.currentTime = start < .001 ? 0 : start;
          video.play().catch(fail);
        } catch (_) { fail(); }
      }
      if (video.src) startVideo();
      else {
        // Keep the original pose visible while waiting, then start the live
        // camera from that pose if the visitor's connection needs more time.
        watchProgress(8000);
        clip.ready.then(ready => {
          if (!valid()) return;
          if (ready) startVideo();
          else fail();
        });
      }
      return true;
    }
    return {prepare, setFocal, cancel, play};
  };
})();
