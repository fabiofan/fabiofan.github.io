(() => {
  const caseIds = ['vasari', 'dooka', 'netease', 'babycare'];
  const isOverview = Boolean(document.getElementById('dooka'));
  const isDookaDetail = !isOverview && decodeURI(location.pathname).startsWith('/brand/豆咔/');
  const context = new URLSearchParams(location.search).get('from');
  const hash = location.hash.slice(1);
  const anchorCase = caseIds.includes(hash) ? hash : '';
  const defaultCase = isOverview ? anchorCase : isDookaDetail ? 'dooka' : 'vasari';
  const caseId = caseIds.includes(context) ? context : defaultCase;
  const returnHref = caseId ? '/?return=brand#work-' + caseId : '/#brand-entry';

  function link(label, href, className = '') {
    const element = document.createElement('a');
    element.textContent = label;
    element.href = href;
    if (className) element.className = className;
    return element;
  }

  if (isOverview) {
    document.documentElement.classList.add('review-brand');
    const mast = document.querySelector('.mast .signature');
    if (mast) mast.replaceWith(link('← 精选作品', returnHref, 'portfolio-return'));
    const footer = document.querySelector('footer');
    if (footer) {
      const navigation = document.createElement('nav');
      navigation.className = 'portfolio-exit';
      navigation.setAttribute('aria-label', '作品集章节导航');
      navigation.append(link('← 返回精选作品', returnHref));
      footer.replaceChildren(navigation);
    }
    // Keep the original banner destination when following an in-case subpage.
    for (const subpage of document.querySelectorAll('a[href="豆咔/index.html"], a[href="瓦萨里全案复盘/深读.html"]')) {
      const url = new URL(subpage.href);
      const fallback = subpage.closest('#vasari-references') ? 'vasari' : 'dooka';
      url.searchParams.set('from', caseId || fallback);
      subpage.href = url.href;
    }
  } else {
    const mast = document.querySelector('.mast .signature, .masthead .wordmark');
    const parent = '/brand/?from=' + caseId + (isDookaDetail ? '#festival' : '#vasari-references');
    if (mast) mast.replaceWith(link('← 品牌案例', parent, 'portfolio-return'));
    const footer = document.querySelector('footer');
    if (footer) footer.prepend(link('← 精选作品', returnHref, 'portfolio-return'));
  }
})();
