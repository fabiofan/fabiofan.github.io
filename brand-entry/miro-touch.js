import { contactMotion } from "./miro-contact-motion.js";

// Photo-space contours are relative to the product display, starting at (1250, 290) on the poster.
// The atlas pairs an edge repair (left) with the original printed package (right).
const cartons = [
  {id:'gift', contour:'141,191 146,186 389,185 394,189 395,396 391,403 141,405', crop:[137,181,263,229,0], angle:3.2, inFront:['green','marble']},
  {id:'tall', contour:'600,214 603,211 666,211 669,214 670,321 666,324 599,323', crop:[595,207,80,122,231], angle:4.4},
  {id:'green', contour:'96,299 199,297 202,404 200,407 97,406', crop:[92,293,115,119,355], angle:4.2},
  {id:'cotton', contour:'119,419 128,418 259,414 262,418 262,490 249,494 123,498 120,495', crop:[115,410,152,93,476], angle:2.5},
  {id:'marble', contour:'347,357 636,355 638,358 641,490 637,494 348,496 345,492', crop:[341,351,305,150,571], angle:2.1, inFront:['mini','flat']},
  {id:'mini', contour:'394,494 398,490 445,490 448,493 449,520 444,523 394,523', crop:[390,486,64,42,723], angle:5.1},
  {id:'front', contour:'404,566 408,563 563,563 568,566 570,575 570,665 567,670 405,670 402,666', crop:[398,559,177,116,767], angle:3.4}
];
const frontEnvelope = '483,486 496,484 499,481 620,482 629,483 635,515 630,519 484,519 482,516';
const sheetUrl = new URL('./miro-packages.png', import.meta.url).href;

function svgElement(tag, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function cutout(crop, isPiece) {
  const [, , width, height, sheetY] = crop;
  const window = svgElement('svg', {width, height, viewBox: [isPiece ? 305 : 0, sheetY, width, height].join(' '), overflow: 'hidden'});
  window.append(svgElement('use', {href: '#miro-sheet'}));
  return window;
}

export function mountMiroTouch(chapter) {
  const link = chapter.querySelector('#work-babycare');
  const art = link?.querySelector('.miro-art');
  if (!art || art.querySelector('.miro-products')) return;
  const svg = svgElement('svg', {class: 'miro-products', viewBox: '-1250 -290 2274 994', 'aria-hidden': 'true', focusable: 'false'});
  const definitions = svgElement('defs', {});
  const sheet = svgElement('image', {id: 'miro-sheet', width: 610, height: 885, href: sheetUrl});
  let ready = false;
  sheet.addEventListener('load', () => { ready = true; });
  definitions.append(sheet);
  const drawings = svgElement('g', {}), targets = svgElement('g', {});
  svg.append(definitions, drawings, targets);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const actions = new Map();
  const playing = new Set();
  let lastPosition;

  for (const carton of cartons) {
    const ink = svgElement('g', {visibility:'hidden'});
    const target = svgElement('polygon', {points: carton.contour, class:'miro-contact', 'data-package':carton.id});
    if (carton.inFront) {
      // These foreground objects stay in front of the rocking package.
      const holes = carton.inFront.map(id => id === 'flat' ? frontEnvelope : cartons.find(c => c.id === id).contour);
      const path = 'M0 0H820V704H0Z ' + holes.map(p => 'M' + p + 'Z').join(' ');
      const clip = svgElement('clipPath', {id:'miro-visible-' + carton.id});
      clip.append(svgElement('path', {d:path, 'clip-rule':'evenodd'}));
      definitions.append(clip);
      for (const el of [ink, target]) el.setAttribute('clip-path', 'url(#miro-visible-' + carton.id + ')');
    }
    const [x, y, width, height] = carton.crop;
    const frame = svgElement('svg', {x, y, width, height, viewBox: '0 0 ' + width + ' ' + height, overflow:'visible'});
    const item = svgElement('g', {class:'miro-piece'});
    item.append(cutout(carton.crop, true));
    frame.append(cutout(carton.crop, false), item);
    ink.append(frame);
    drawings.append(ink);
    targets.append(target);
    let animation;
    function nudge(direction, vertical = 0) {
      if (!ready || reduced.matches || animation) return;
      const tilt = direction * carton.angle;
      const down = Math.abs(vertical) * Math.min(4, carton.crop[3] * .022);
      // Rock about the contact edge on the table, keeping the opposite corner free to lift.
      item.style.transformOrigin = direction > 0 ? '96% 98%' : '4% 98%';
      const keys = contactMotion.frames.map(({offset, value}) => ({
        offset, transform:'translateY(' + (value * down).toFixed(2) + 'px) rotate(' + (value * tilt).toFixed(3) + 'deg)'
      }));
      ink.setAttribute('visibility', 'visible');
      animation = item.animate(keys, {duration:contactMotion.duration, easing:'linear'});
      playing.add(animation);
      animation.onfinish = animation.oncancel = () => {
        playing.delete(animation);
        animation = null;
        ink.setAttribute('visibility', 'hidden');
      };
    }
    actions.set(carton.id, nudge);
    function contact(event) {
      const r = target.getBoundingClientRect();
      const dx = lastPosition && lastPosition.id === event.pointerId ? event.clientX-lastPosition.x : 0;
      const dy = lastPosition && lastPosition.id === event.pointerId ? event.clientY-lastPosition.y : 0;
      const nearLeft = event.clientX < r.left + r.width/2;
      const side = Math.abs(dx) > Math.max(1,Math.abs(dy)*.45) ? Math.sign(dx) : nearLeft ? 1 : -1;
      nudge(side, dy / (Math.abs(dx) + Math.abs(dy) || 1));
    }
    target.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') contact(event); });
    target.addEventListener('pointerdown', event => { if (event.pointerType === 'touch') contact(event); });
  }
  link.addEventListener('pointermove', e => {lastPosition = {x:e.clientX,y:e.clientY,id:e.pointerId};});
  link.addEventListener('pointerleave', () => { lastPosition = null; });
  link.addEventListener('focus', () => { if (link.matches(':focus-visible')) actions.get('gift')(1); });
  function stop() { for (const anim of playing) anim.cancel(); }
  reduced.addEventListener('change', stop);
  window.addEventListener('pagehide', stop);
  art.append(svg);
}
