(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const padded = number => String(number).padStart(2, '0');
  const directory = byId('directory');
  const original = byId('original');
  const originalImage = byId('original-image');
  const originalSize = byId('original-size');
  const hint = byId('gallery-hint');
  const entries = [];
  let works = [];
  let activeIndex = -1;

  function fillDirectory(goTo) {
    let group = null;
    let medium = null;
    works.forEach((work, index) => {
      if (work.medium !== medium) {
        medium = work.medium;
        group = document.createElement('section');
        group.className = 'directory-group';
        const heading = document.createElement('h3');
        heading.textContent = medium;
        group.append(heading);
        byId('directory-list').append(group);
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'directory-entry';
      const position = document.createElement('span');
      position.textContent = padded(index + 1);
      const name = document.createElement('span');
      name.textContent = work.title;
      button.append(position, name);
      if (work.size) {
        const size = document.createElement('small');
        size.textContent = work.size;
        button.append(size);
      }
      button.addEventListener('click', () => {
        directory.close();
        goTo(index);
      });
      entries.push(button);
      group.append(button);
    });
  }

  function update(index) {
    if (!works[index] || activeIndex === index) return;
    const work = works[index];
    if (activeIndex >= 0) {
      entries[activeIndex].removeAttribute('aria-current');
      hint.classList.add('used');
    }
    activeIndex = index;
    byId('art-medium').textContent = work.medium;
    const size = byId('art-size');
    size.hidden = !work.size;
    size.textContent = work.size || '';
    byId('art-title').textContent = work.title;
    byId('art-number').textContent = padded(index + 1);
    byId('previous-work').disabled = index === 0;
    byId('next-work').disabled = index === works.length - 1;
    byId('art-status').textContent = [work.medium, work.title, '第' + (index + 1) + '件，共' + works.length + '件'].join('，');
    entries[index].setAttribute('aria-current', 'true');
  }

  function openOriginal(index) {
    const work = works[index];
    if (!work) return;
    byId('original-title').textContent = work.title;
    byId('original-credit').textContent = '范文博 · ' + work.medium;
    originalSize.hidden = !work.size;
    originalSize.textContent = work.size || '';
    originalImage.alt = work.medium + ' · ' + work.title;
    originalImage.src = work.original || work.src;
    original.showModal();
  }

  function init(items, controls) {
    works = items;
    byId('art-total').textContent = padded(works.length);
    fillDirectory(controls.goTo);
    byId('next-work').addEventListener('click', () => controls.next());
    byId('previous-work').addEventListener('click', () => controls.previous());
    byId('open-directory').addEventListener('click', () => {
      directory.showModal();
      directory.scrollTop = 0;
    });
    byId('open-original').addEventListener('click', () => openOriginal(activeIndex));
    document.querySelectorAll('.gallery-dialog').forEach(dialog => {
      dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    });
    directory.addEventListener('click', event => {
      if (event.target !== directory) return;
      const bounds = directory.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right) directory.close();
    });
    update(0);
  }

  window.GalleryUI = { init, update, openOriginal };
})();
