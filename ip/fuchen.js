/* Display the exported Canva phrases in the same order as the source text. */
(() => {
  'use strict';

  const script = document.currentScript;
  const manifestURL = new URL(script.dataset.manifest || 'phrases.json', script.src);
  const baseURL = new URL(script.dataset.base || '.', manifestURL);
  const artwork = new Map();
  const listeners = new Set();
  const pendingRuns = new WeakMap();
  const chinese = /[\u3400-\u9fff\uf900-\ufaff\u3001-\u303f\uff01-\uff65]/;
  const parts = /([\u3400-\u9fff\uf900-\ufaff\u3001-\u303f\uff01-\uff65]+)/;
  const plainTextOnly = new Set(['script','style','title','textarea','option','svg','text','tspan','desc','noscript','template']);
  const textSlots = new Set(['project-title', 'project-description', 'return-projects']);
  let ready = false;

  const visibleRuns = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      visibleRuns.unobserve(entry.target);
      const paint = pendingRuns.get(entry.target);
      pendingRuns.delete(entry.target);
      paint?.();
    }
  }, { rootMargin: '160px' });

  function subscribe(callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
  }
  const serverSnapshot = () => false;
  const snapshot = () => ready;

  function registerArtwork(entry) {
    const url = new URL(entry.src || entry.id + '.png', baseURL);
    if (!entry.text || !entry.id || url.origin !== location.origin) return;
    artwork.set(entry.text, { id: entry.id, url: url.href, mask: 'url(' + JSON.stringify(url.href) + ')' });
  }

  function decodeArtwork(asset) {
    if (!asset.decoded) {
      const image = new Image();
      image.src = asset.url;
      asset.decoded = image.decode().then(() => Boolean(image.naturalWidth), () => false);
    }
    return asset.decoded;
  }

  async function load() {
    if (!CSS.supports('mask-image', 'linear-gradient(black,black)') &&
        !CSS.supports('-webkit-mask-image', 'linear-gradient(black,black)')) return 0;
    const response = await fetch(manifestURL);
    if (!response.ok) return 0;
    const manifest = await response.json();
    manifest.runs.forEach(registerArtwork);
    ready = artwork.size > 0;
    if (ready) {
      document.documentElement.classList.add('fu-art-ready');
      listeners.forEach(callback => callback());
    }
    return artwork.size;
  }

  function wrap(runtime, React) {
    function TextRun({ value }) {
      const available = React.useSyncExternalStore(subscribe, snapshot, serverSnapshot);
      const anchor = React.useRef(null);
      const [painted, setPainted] = React.useState(null);
      const segments = value.split(parts);
      const hasArtwork = available && segments.some(segment => artwork.has(segment));
      React.useEffect(() => {
        const node = anchor.current;
        if (!hasArtwork || !node) return;
        let current = true;
        pendingRuns.set(node, async () => {
          const assets = value.split(parts).map(segment => artwork.get(segment)).filter(Boolean);
          const decoded = await Promise.all(assets.map(decodeArtwork));
          if (current) setPainted({ value, assets: new Set(assets.filter((asset, index) => decoded[index])) });
        });
        visibleRuns.observe(node);
        return () => {
          current = false;
          visibleRuns.unobserve(node);
          pendingRuns.delete(node);
        };
      }, [value, hasArtwork]);
      if (!hasArtwork) return value;
      const valid = painted?.value === value ? painted.assets : null;
      const children = segments.map((segment, index) => {
        const asset = artwork.get(segment);
        if (!valid?.has(asset)) return segment;
        return runtime.jsx('fu-phrase', {
          className: 'fu-phrase',
          'data-fu-id': asset.id,
          style: { '--fu-image': asset.mask },
          children: segment
        }, index);
      });
      return runtime.jsx('fu-run', {ref: anchor, className: 'fu-run', children});
    }

    function decorate(child, key) {
      return typeof child === 'string' && chinese.test(child)
        ? runtime.jsx(TextRun, {value: child}, key)
        : child;
    }

    function decorateCall(create) {
      return function(type, props, key) {
        if (((typeof type === 'string' && !plainTextOnly.has(type)) || textSlots.has(props?.className)) && props?.children != null) {
          const children = props.children;
          if (typeof children === 'string' && chinese.test(children)) {
            props = {...props, children: decorate(children)};
          } else if (Array.isArray(children) &&
                     children.some(child => typeof child === 'string' && chinese.test(child))) {
            props = {...props, children: children.map((child,index) => decorate(child, 'fu-' + index))};
          }
        }
        return create(type, props, key);
      };
    }
    return {...runtime, jsx: decorateCall(runtime.jsx), jsxs: decorateCall(runtime.jsxs)};
  }

  // Native text stays selectable. Show the browser's ordinary selection paint
  // while dragging instead of clipping its highlight to the artwork's ink.
  const selected = new Set();
  document.addEventListener('selectionchange', () => {
    const selection = getSelection();
    const range = selection && !selection.isCollapsed && selection.rangeCount
      ? selection.getRangeAt(0) : null;
    const previous = new Set(selected);
    if (range) {
      for (const phrase of document.querySelectorAll('.fu-phrase')) {
        if (range.intersectsNode(phrase)) {
          phrase.setAttribute('data-fu-selection','');
          selected.add(phrase);
          previous.delete(phrase);
        }
      }
    }
    for (const phrase of previous) {
      phrase.removeAttribute('data-fu-selection');
      selected.delete(phrase);
    }
  });
  window.FuchenPhrases = {wrap, ready: load().catch(() => 0)};
})();
