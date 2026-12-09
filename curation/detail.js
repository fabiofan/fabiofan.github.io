(() => {
  const dialog = document.getElementById('detail');
  const viewport = dialog.querySelector('#detail-window');
  const photo = dialog.querySelector('#detail-img');
  const zoomButton = dialog.querySelector('#zoom');
  const credit = dialog.querySelector('#photo-credit');
  let zoomed = false;
  let center = [0.5, 0.5];
  let dimensions = [0, 0];
  let layout;
  let drag;

  function place(centerFraction, frame, picture) {
    if (picture <= frame) return (frame - picture) / 2;
    return Math.max(frame - picture, Math.min(0, frame / 2 - centerFraction * picture));
  }

  function render() {
    const w = viewport.clientWidth;
    const h = viewport.clientHeight;
    if (!dialog.open || !w || !h || !dimensions[0] || !dimensions[1]) return;
    const fit = Math.min(w / dimensions[0], h / dimensions[1]);
    const width = dimensions[0] * fit * (zoomed ? 2.5 : 1);
    const height = dimensions[1] * fit * (zoomed ? 2.5 : 1);
    const left = place(center[0], w, width);
    const top = place(center[1], h, height);
    if (zoomed) {
      // A panoramic or portrait photo can still have a margin after zooming in.
      const insets = Math.max(0, (h - height) / 2) + 'px ' + Math.max(0, (w - width) / 2) + 'px';
      if (viewport.style.getPropertyValue('--photo-insets') !== insets) {
        viewport.style.setProperty('--photo-insets', insets);
      }
    }
    layout = { width, height, left, top };
    // Keep the stored center inside the same pan limits as the visible image.
    center = [(w / 2 - left) / width, (h / 2 - top) / height];
    photo.style.width = width + 'px';
    photo.style.height = height + 'px';
    photo.style.transform = `translate3d(${left}px,${top}px,0)`;
  }

  function setZoom(active, point = [0.5, 0.5]) {
    zoomed = active;
    center = point;
    viewport.classList.toggle('zoomed', active);
    viewport.style.cursor = active ? '' : 'zoom-in';
    zoomButton.setAttribute('aria-pressed', String(active));
    zoomButton.textContent = active ? '查看全图 －' : '放大细看 ＋';
    render();
  }

  function move(dx, dy) {
    center = [center[0] + dx / layout.width, center[1] + dy / layout.height];
    render();
  }

  window.openVenueDetail = function ({ image, scene, focusPoint }) {
    drag = null;
    layout = null;
    dimensions = [image.naturalWidth, image.naturalHeight];
    dialog.querySelector('#detail-name').textContent = scene.title;
    photo.alt = scene.alt;
    photo.src = image.currentSrc || image.src;
    credit.textContent = scene.credit || '';
    if (/^https:\/\//i.test(scene.source || '')) {
      const link = document.createElement('a');
      link.href = scene.source;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = scene.credit || '图片来源';
      credit.replaceChildren(link);
    }
    if (!dialog.open) dialog.showModal();
    setZoom(Boolean(focusPoint), focusPoint || [0.5, 0.5]);
  };

  photo.addEventListener('load', () => {
    dimensions = [photo.naturalWidth, photo.naturalHeight];
    render();
  });
  new ResizeObserver(render).observe(viewport);
  zoomButton.addEventListener('click', () => setZoom(!zoomed));
  dialog.querySelector('#close-detail').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    drag = null;
    layout = null;
    setZoom(false);
  });

  viewport.addEventListener('pointerdown', event => {
    if (!layout || !event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = drag.x - event.clientX;
    const dy = drag.y - event.clientY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (zoomed) move(dx, dy);
  });
  viewport.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved) {
      const rect = viewport.getBoundingClientRect();
      const x = (event.clientX - rect.left - viewport.clientLeft - layout.left) / layout.width;
      const y = (event.clientY - rect.top - viewport.clientTop - layout.top) / layout.height;
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) setZoom(!zoomed, zoomed ? [0.5, 0.5] : [x, y]);
    }
    drag = null;
  });
  viewport.addEventListener('lostpointercapture', () => { drag = null; });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      return;
    }
    const delta = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] }[event.key];
    if (delta) {
      event.stopPropagation();
      event.preventDefault();
      if (zoomed && layout) move(...delta);
    } else if (event.target === viewport && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      setZoom(!zoomed);
    }
  });
})();
