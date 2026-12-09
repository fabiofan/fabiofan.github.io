(() => {
  const chapters = {
    dali: { title: '达利的《神曲》', photo: 'threshold.webp', start: '#stop-1' },
    forum: { title: '清华美育论坛', photo: 'materials/forum-poster-hd.webp', start: '#forum-opening' },
    morandi: { title: '莫兰迪与我', photo: 'look.webp', start: '#artist-intro' }
  };
  const project = document.body.dataset.project;
  if (!project) {
    // Keep the original single-page scene URLs working after the catalogue redesign.
    function redirectOldScene() {
      const match = /^#(dali|morandi|forum)(?:\/([1-4]))?$/.exec(location.hash);
      if (!match) return;
      const [, chapter, stop] = match;
      const starts = { dali:'#stop-1', morandi:'#artist-intro', forum:'' };
      const anchor = stop ? '#stop-' + stop : starts[chapter];
      location.replace(chapter + '.html' + anchor);
    }
    redirectOldScene();
    window.addEventListener('hashchange', redirectOldScene);
    return;
  }

  const fromFoyer = new URLSearchParams(location.search).get('from') === 'foyer';
  const order = fromFoyer ? ['dali', 'forum', 'morandi'] : ['dali', 'morandi', 'forum'];
  const index = order.indexOf(project);
  if (index < 0) return;
  const overview = fromFoyer ? 'foyer.html#' + project : 'index.html#entry-' + project;
  if (fromFoyer) {
    // Use native navigation in both directions between a case and its foyer entry.
    const navigationStyle = document.createElement('style');
    navigationStyle.textContent = '@view-transition { navigation:none; }';
    document.head.append(navigationStyle);
  }
  function returnLink(label) {
    const link = document.createElement('a');
    link.className = 'catalogue-return';
    link.href = overview;
    link.innerHTML = '<span aria-hidden="true">←</span>';
    link.append(label);
    return link;
  }

  const header = document.querySelector('[data-mast]');
  if (header) {
    const signature = document.createElement('span');
    signature.className = 'signature';
    signature.lang = 'en';
    signature.textContent = 'Fan Wenbo';
    header.replaceChildren(returnLink('策展与活动'), signature);
  }
  const footer = document.querySelector('[data-chapter-nav]');
  if (footer) {
    const nav = document.createElement('nav');
    nav.className = 'chapter-nav';
    nav.setAttribute('aria-label', '项目导航');
    nav.append(returnLink('策展与活动'));
    const nextId = order[index + 1];
    const next = chapters[nextId];
    if (next) {
      const link = document.createElement('a');
      link.className = 'chapter-next';
      link.dataset.target = nextId;
      link.href = nextId + '.html' + (fromFoyer ? '?from=foyer' + next.start : '');
      link.innerHTML = '<img alt="" loading="lazy"><span><small>下一场</small><strong></strong></span><i aria-hidden="true">→</i>';
      const image = link.querySelector('img');
      image.src = 'assets/' + nextId + '/' + next.photo;
      if (nextId === 'forum') {
        image.width = 3392;
        image.height = 3008;
        image.style.aspectRatio = 'auto';
        image.style.borderRadius = '2%';
      }
      link.querySelector('strong').textContent = next.title;
      nav.append(link);
    }
    footer.replaceChildren(nav);
  }

  const dialog = document.createElement('dialog');
  dialog.id = 'detail';
  dialog.setAttribute('aria-labelledby', 'detail-name');
  dialog.innerHTML = '<div class="detail-top"><h2 id="detail-name"></h2><button type="button" id="close-detail">返回现场 ×</button></div><div id="detail-window" tabindex="0" aria-label="现场照片，放大后可拖动或用方向键移动"><img id="detail-img" alt="" draggable="false"></div><div class="detail-foot"><span id="photo-credit"></span><button type="button" id="zoom" aria-pressed="false">放大细看 ＋</button></div>';
  document.body.append(dialog);

  document.querySelectorAll('[data-photo]').forEach(button => button.setAttribute('aria-haspopup', 'dialog'));
  let opener;
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-photo]');
    if (!button || !window.openVenueDetail) return;
    const photoPath = button.dataset.photo;
    const filename = photoPath.split('/').pop();
    const scene = window.venueScenes?.[project]?.find(item =>
      photoPath === 'assets/' + project + '/' + item.file || item.file === filename);
    const image = new Image();
    image.src = photoPath;
    const description = button.dataset.caption || button.querySelector('img')?.alt;
    opener = button;
    window.openVenueDetail({
      image,
      scene: {
        ...scene,
        title: description || scene?.title || '现场照片',
        alt: scene?.alt || description || '',
        credit: scene?.credit || button.dataset.credit || '范文博项目留存'
      }
    });
  });
  dialog.addEventListener('close', () => {
    if (opener?.isConnected) opener.focus({ preventScroll:true });
  });
})();
