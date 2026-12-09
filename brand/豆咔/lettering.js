(() => {
  const artwork = window.dooLettering;
  if (!artwork || !CSS.supports('mask-size', '1em') && !CSS.supports('-webkit-mask-size', '1em')) return;
  const root = document.documentElement;
  root.classList.add('case-lettering');
  if (!getComputedStyle(root).getPropertyValue('--case-mask').trim()) return;

  const [lines, pieces] = artwork;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    if (Object.hasOwn(lines, walker.currentNode.data.trim())) nodes.push(walker.currentNode);
  }

  for (const node of nodes) {
    const words = lines[node.data.trim()];
    const run = document.createElement('span');
    run.className = 'case-run';
    words.forEach((word, index) => {
      if (index) run.append(document.createElement('wbr'));
      const [left, top, width, height] = pieces[word];
      const part = document.createElement('i');
      part.className = 'case-piece';
      part.style.setProperty('--x', -left + 'em');
      part.style.setProperty('--y', -top + 'em');
      part.style.setProperty('--w', width + 'em');
      part.style.setProperty('--h', height + 'em');
      const original = document.createElement('b');
      original.textContent = word;
      part.append(original);
      run.append(part);
    });
    node.replaceWith(run);
  }
})();
