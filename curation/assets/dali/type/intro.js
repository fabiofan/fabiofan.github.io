// Preserve the live text and its reading order while displaying the owner's printed lettering.
(() => {
  if (!window.CSS || (!CSS.supports('mask-size', '1em') && !CSS.supports('-webkit-mask-size', '1em'))) return;

  const phrases = [
    ["品牌识别", "与策展"],
    ["字形与色彩之间，", "有设计者对品牌的判断。"],
    ["作品与作品之间，", "有策展人对艺术家的阅读。"]
  ];
  const words = phrases.flat();
  for (const element of document.querySelectorAll('[data-intro-ink]')) {
    const phrase = phrases.find(parts => parts.join('') === element.textContent.trim());
    if (!phrase || !getComputedStyle(element).getPropertyValue('--intro-sheet')) continue;
    if (phrase !== phrases[0]) element.classList.add('intro-ink-copy');
    const run = document.createDocumentFragment();
    phrase.forEach((part, index) => {
      if (index) run.append(document.createElement('wbr'));
      const word = document.createElement('span');
      word.className = 'intro-ink-word intro-ink-' + words.indexOf(part);
      const text = document.createElement('span');
      text.textContent = part;
      word.append(text);
      run.append(word);
    });
    element.replaceChildren(run);
  }
})();
