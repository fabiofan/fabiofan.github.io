(() => {
  function offset(value, space) {
    if (value === 'left' || value === 'top') return 0;
    if (value === 'right' || value === 'bottom') return space;
    if (value === 'center') return space / 2;
    if (value.endsWith('%')) return space * parseFloat(value) / 100;
    return parseFloat(value) || 0;
  }

  function framing(image) {
    const rect = image.getBoundingClientRect();
    const css = getComputedStyle(image);
    const [x, y = '50%'] = css.objectPosition.split(/\s+/);
    const scale = Math.max(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const left = rect.left + offset(x, rect.width - width);
    const top = rect.top + offset(y, rect.height - height);

    // A hovered thumbnail can be larger than the card that crops it.
    const clip = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    let radius = css.borderTopLeftRadius;
    for (let parent = image.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const bounds = parent.getBoundingClientRect();
      if (style.overflowX !== 'visible') {
        clip.left = Math.max(clip.left, bounds.left);
        clip.right = Math.min(clip.right, bounds.right);
      }
      if (style.overflowY !== 'visible') {
        clip.top = Math.max(clip.top, bounds.top);
        clip.bottom = Math.min(clip.bottom, bounds.bottom);
      }
      if (parseFloat(style.borderTopLeftRadius)) radius = style.borderTopLeftRadius;
    }
    return { left, top, width, height, clip, radius };
  }

  window.animatePortal = async function ({ cardImage, stageImage, entering, reduce }) {
    if (reduce || !Element.prototype.animate || !cardImage.naturalWidth || !stageImage.naturalWidth) return;
    const card = framing(cardImage);
    const stage = framing(stageImage);
    if (!card.width || !card.height || !stage.width || !stage.height) return;
    const endpoints = entering ? [card, stage] : [stage, card];

    const layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:2147483646;contain:strict;';
    const photo = document.createElement('img');
    photo.alt = '';
    photo.src = stageImage.currentSrc || stageImage.src;
    photo.style.cssText = 'position:absolute;inset:0 auto auto 0;display:block;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;transform-origin:0 0;pointer-events:none;';
    photo.style.width = stageImage.naturalWidth + 'px';
    photo.style.height = stageImage.naturalHeight + 'px';
    layer.append(photo);
    // A native modal sits in the top layer above every body z-index.
    const host = stageImage.closest('dialog[open]') || document.body;
    host.append(layer);

    try {
      const viewport = layer.getBoundingClientRect();
      const masks = endpoints.map(({ clip, radius }) => ({
        clipPath: `inset(${clip.top - viewport.top}px ${viewport.right - clip.right}px ${viewport.bottom - clip.bottom}px ${clip.left - viewport.left}px round ${radius})`
      }));
      const poses = endpoints.map(({ left, top, width, height }) => ({
        transform: `translate(${left - viewport.left}px, ${top - viewport.top}px) scale(${width / stageImage.naturalWidth}, ${height / stageImage.naturalHeight})`
      }));
      const timing = { duration: 650, easing: 'cubic-bezier(.32,0,.18,1)', fill: 'both' };
      const maskMotion = layer.animate(masks, timing);
      const photoMotion = photo.animate(poses, timing);
      await Promise.all([maskMotion.finished, photoMotion.finished]);
    } finally {
      layer.remove();
    }
  };
})();
