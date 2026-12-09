'use strict';

// A local sample brief. Each format has a prepared crop of the same artwork.
const bench = document.querySelector('.wf-bench');
const choices = document.getElementById('wf-choices');
const record = document.getElementById('wf-record');
const steps = bench.querySelectorAll('.wf-progress li');
const dispatchButton = document.getElementById('wf-dispatch');
const deliverButton = document.getElementById('wf-deliver');
const resetButton = document.getElementById('wf-reset');
const assetLink = document.getElementById('wf-asset');

function showFormat() {
  const selected = choices.querySelector('input:checked');
  dispatchButton.disabled = !selected;
  const format = selected?.value || 'banner';
  for (const part of bench.querySelectorAll('[data-format]')) {
    part.hidden = part.dataset.format !== format;
  }
  const image = bench.querySelector('.wf-art:not([hidden]) img');
  if (!image.getAttribute('src')) image.src = window.wfDeliverables[format];
  assetLink.href = image.src;
  assetLink.download = format === 'banner' ? '树桩小屋-电商横幅-1200x675.jpg' : '树桩小屋-包装封面-960x1200.jpg';
}

function showTaskStep(state) {
  bench.dataset.state = state;
  const step = ['request', 'assign', 'deliver'].indexOf(state);
  for (const [index, item] of steps.entries()) {
    if (index === step) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    item.classList.toggle('wf-done', index < step);
  }
  choices.hidden = state !== 'request';
  record.hidden = state === 'request';
  for (const label of record.querySelectorAll('[data-step]')) label.hidden = label.dataset.step !== state;
  dispatchButton.hidden = state !== 'request';
  deliverButton.hidden = state !== 'assign';
  assetLink.hidden = state !== 'deliver';
  resetButton.hidden = state === 'request';
}

choices.addEventListener('change', showFormat);
dispatchButton.addEventListener('click', () => {
  showTaskStep('assign');
  deliverButton.focus({preventScroll:true});
});
deliverButton.addEventListener('click', () => {
  showTaskStep('deliver');
  assetLink.focus({preventScroll:true});
});
resetButton.addEventListener('click', () => {
  choices.querySelector('input:checked').checked = false;
  showFormat();
  showTaskStep('request');
  choices.querySelector('input').focus({preventScroll:true});
});
showFormat();

const range = document.getElementById('booth-range');
const stage = document.querySelector('.booth-frame');
const layoutImage = document.getElementById('booth-layout');
const layers = [...document.querySelectorAll('.layout-switches input')];
const layoutImages = Array.from({length: 8}, (_, mask) => {
  if (mask === 0) return './草稿素材/dooka-booth-shell.webp';
  if (mask === 7) return './草稿素材/dooka-booth-finish.webp';
  return './草稿素材/展位分区/layout-' + mask + '.webp';
});
function compareBooth() {
  const split = range.valueAsNumber;
  stage.style.setProperty('--split', split + '%');
  stage.querySelector('.handle').hidden = split === 0 || split === 100;
  range.setAttribute('aria-valuetext', split === 0 ? '当前布置' : '空场占 ' + split + '%');
}
function assembleBooth() {
  const enabled = layers.filter(layer => layer.checked);
  const mask = enabled.reduce((sum, layer) => sum + Number(layer.value), 0);
  layoutImage.src = layoutImages[mask];
  layoutImage.alt = mask ? '当前展位布置：' + enabled.map(layer => layer.labels[0].textContent.trim()).join('、') : '空展位';
  range.value = 0;
  range.disabled = mask === 0;
  compareBooth();
}
for (const layer of layers) layer.addEventListener('change', assembleBooth);
range.addEventListener('input', compareBooth);
assembleBooth();

const viewer = document.getElementById('image-view');
const largeImage = document.getElementById('large-image');
const caption = document.getElementById('image-caption');
for (const button of document.querySelectorAll('[data-image]')) {
  button.addEventListener('click', () => {
    largeImage.src = button.dataset.image;
    largeImage.alt = button.dataset.caption;
    caption.textContent = button.dataset.caption;
    caption.setAttribute('aria-label', button.dataset.caption);
    viewer.showModal();
    viewer.querySelector('.image-scroll').scrollLeft = 0;
  });
}
document.getElementById('close-view').addEventListener('click', () => viewer.close());
viewer.addEventListener('click', event => {
  if (event.target !== viewer) return;
  const rect = viewer.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) viewer.close();
});
