(() => {
  'use strict';
  const projects = {
    dali: {
      title: '达利的《神曲》', full: '达利的《神曲》版画展——致敬但丁', kind: '版画展', year: '2019',
      role: '北京山水美术馆 · 华兴、范文博共同策展',
      points: [[.70,.43], [.35,.40], [.59,.40], [.63,.45]], feature: ['看展墙','看装裱','看版画','读展墙']
    },
    morandi: {
      title: '莫兰迪与我', full: '莫兰迪与我', kind: '儿童美育展', year: '2019', role: '北京场 · 活动策展 范文博',
      points: [[.20,.30],[.50,.47],[.54,.62],[.65,.41]], feature: ['看画框','看瓶罐','看创作桌','看画布']
    },
    forum: {
      title: '清华美育论坛', full: '2021 全国中小学美育建设校长论坛', kind: '论坛', year: '2021',
      role: '清华大学美术学院 · 活动策划、视觉设计 范文博',
      points: [[.507,.302],[.676,.502],[.68,.50],[.51,.58]], feature: ['读展牌','读主屏','看会场','看合影']
    }
  };

  const $ = id => document.getElementById(id);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const lobby = $('lobby'), room = $('room'), stage = $('stage');
  const order = Object.keys(projects);
  let depth = null;
  let introducedLook = false;
  let previousDoor = null;
  const passageMedia = { plate: 'assets/passage/vestibule.webp', clip: null };
  let current = null;
  let busy = false;
  let requestPending = false;
  let modePhoto = null;

  function art(element, title) {
    element.textContent = title;
    const file = window.venueTitleArt?.[title];
    if (!file) return;
    const text = document.createElement('span');
    text.className = 'art-text';
    text.textContent = title;
    const shape = new Image();
    shape.className = 'title-art';
    shape.alt = '';
    shape.src = 'assets/type/' + file;
    shape.addEventListener('error', () => { element.textContent = title; }, {once:true});
    element.replaceChildren(text, shape);
  }

  function photo(key, index) {
    const scene = window.venueScenes[key][index];
    const img = new Image();
    img.alt = scene.alt;
    img.style.objectPosition = scene.position;
    img.src = 'assets/' + key + '/' + scene.file;
    img.draggable = false;
    return img;
  }

  art(document.querySelector('h1'), '活动与策展');
  window.venuePassage.mount($('gates'), {
    projects: order.map(key => {
      const scene = window.venueScenes[key][0];
      return {...projects[key], key, image: 'assets/'+key+'/'+scene.file, position: scene.position};
    }),
    plate: passageMedia.plate,
    onEnter: key => navigate(key, 0)
  });

  function neighbour(key, forward) {
    return order[order.indexOf(key)+(forward ? 1 : -1)];
  }

  function readRoute() {
    const m = /^#(dali|morandi|forum)(?:\/(\d{1,2}))?$/.exec(location.hash);
    if (!m) return null;
    return { key: m[1], i: Math.max(0, Math.min(window.venueScenes[m[1]].length - 1, Number(m[2] || 1) - 1)) };
  }

  function navigate(key, i) {
    if (busy) return;
    const url = '#' + key + '/' + (i + 1);
    if (current) {
      history.replaceState(history.state, '', url);
    } else {
      history.pushState({ venueEntry: true }, '', url);
    }
    reconcile();
  }

  function leave() {
    if (busy) return;
    if (history.state?.venueEntry) history.back();
    else {
      history.replaceState(null, '', location.href.split('#')[0]);
      reconcile();
    }
  }

  function changeBy(n) {
    if (!current || busy || $('detail').open) return;
    const i = current.i + n;
    const count = window.venueScenes[current.key].length;
    if (i >= 0 && i < count) return navigate(current.key, i);
    const key = neighbour(current.key, n > 0);
    if (key) navigate(key, n > 0 ? 0 : window.venueScenes[key].length - 1);
    else leave();
  }

  async function getLayer(key, index) {
    const el = document.createElement('div');
    el.className = 'scene-layer';
    const image = photo(key, index);
    await image.decode();
    el.append(image);
    return el;
  }

  function setRoomChrome(visible) {
    for (const selector of ['.room-head','.room-foot','.scrim']) {
      const el = room.querySelector(selector);
      el.style.opacity = visible ? '1' : '0';
    }
    $('near').hidden = !visible;
    if (!visible) {
      $('door-ahead').hidden = true;
      room.querySelector('.look-hint').classList.remove('is-new');
    }
  }

  function updateInfo() {
    const { key, i } = current;
    const p = projects[key], scenes = window.venueScenes[key], scene = scenes[i];
    const name = p.full + ' · ' + scene.title;
    document.title = name + ' | Fan Wenbo';
    $('room-name').textContent = p.full;
    $('role').textContent = p.role;
    $('scene-title').textContent = scene.title;
    $('caption').textContent = scene.caption;
    const nextProject = neighbour(key, true);
    const priorProject = neighbour(key, false);
    const last = i === scenes.length - 1;
    $('next-name').textContent = !last ? scenes[i+1].title : nextProject ? '进入' + projects[nextProject].title : '回到门厅';
    $('prev').setAttribute('aria-label', i > 0 ? '上一幕' : priorProject ? '回到' + projects[priorProject].title : '返回门厅');
    const door = $('door-ahead');
    door.hidden = !last || !nextProject;
    if (!door.hidden) {
      const destinationImage = photo(nextProject, 0);
      door.querySelector('.door-view').style.backgroundImage = 'url("' + destinationImage.src + '")';
      door.querySelector('.door-view').style.backgroundPosition = destinationImage.style.objectPosition;
      door.querySelector('.destination').textContent = projects[nextProject].title + ' ↗';
      door.setAttribute('aria-label','穿门前往' + projects[nextProject].title);
    }
    const stops = $('stops');
    const anchorHadFocus = stops.contains(document.activeElement);
    if (stops.dataset.key !== key) {
      stops.dataset.key = key;
      stops.replaceChildren(...scenes.map((s,n) => {
        const b = document.createElement('button');
        b.textContent = s.title;
        b.setAttribute('aria-label', '前往' + s.title);
        b.onclick = () => navigate(key,n);
        return b;
      }));
    }
    for (const [n,b] of Array.from(stops.children).entries()) {
      if (n === i) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current');
    }
    if (anchorHadFocus) stops.children[i].focus({preventScroll:true});
    $('near-label').textContent = p.feature[i];
    $('near').setAttribute('aria-label',p.feature[i] + '，放大细看');
    $('status').textContent = name + '，' + (i+1) + ' / ' + scenes.length;
    updatePoint();
    if (scenes[i+1]) photo(key,i+1);
  }

  function updatePoint() {
    if (!current || !modePhoto || busy) return;
    const near = $('near');
    const rect = stage.getBoundingClientRect();
    const w = modePhoto.naturalWidth, h = modePhoto.naturalHeight;
    const scale = Math.max(rect.width/w, rect.height/h);
    const focal = modePhoto.style.objectPosition.split(' ').map(v => parseFloat(v)/100);
    const xy = projects[current.key].points[current.i];
    const x = (rect.width - w*scale)*focal[0]+xy[0]*w*scale;
    const featureY = (rect.height - h*scale)*focal[1]+xy[1]*h*scale;
    // Pin the control below the lettering so visitors can read the matching forum title.
    const y = current.key === 'forum' && current.i < 2 ? featureY + Math.min(74,rect.height*.085) : featureY;
    // Outside the visible crop, the header still provides access to the full photograph.
    near.hidden = x < 22 || x > rect.width - (rect.width<640?22:108) || y < 85 || y > room.querySelector('.room-foot').getBoundingClientRect().top-30;
    near.style.left = x+'px';
    near.style.top = y+'px';
  }

  function focusWithoutScroll(node) {
    node?.focus({preventScroll:true});
  }

  function mountDepth() {
    depth?.destroy();
    depth = current && window.venueDepth.mount({
      layer: modePhoto.parentElement, image: modePhoto, key: current.key, index: current.i, reduce: reduced.matches
    });
    if (!introducedLook && !reduced.matches && location.protocol !== 'file:') {
      introducedLook = true;
      const hint = room.querySelector('.look-hint');
      hint.textContent = matchMedia('(pointer: coarse)').matches ? '左右拖动环视 · 上下滑动前进' : '移动鼠标环视 · 滚动向前';
      hint.classList.add('is-new');
      setTimeout(() => hint.classList.remove('is-new'), 4600);
    }
  }

  async function crossBoundary(to) {
    const from = current;
    // Decode the destination while the visitor can still see the previous room.
    const target = to ? await getLayer(to.key, to.i) : null;
    if (!from && to) previousDoor = to.key;
    const reverse = !to || Boolean(from && order.indexOf(to.key) < order.indexOf(from.key));
    if (from) setRoomChrome(false);
    await window.venuePassage.travel({
      fromKey: from?.key || null, toKey: to?.key || null, targetPhoto: target?.firstChild, reverse,
      reduce: reduced.matches, clip: from && to ? passageMedia.clip : null,
      onCross: () => {
        depth?.destroy();
        depth = null;
        current = to;
        if (to) {
          modePhoto = target.firstChild;
          stage.replaceChildren(target);
          room.hidden = false;
          lobby.inert = true;
          document.documentElement.style.overflow = 'hidden';
          updateInfo();
          setRoomChrome(false);
        } else {
          modePhoto = null;
          room.hidden = true;
          lobby.inert = false;
          stage.replaceChildren();
          document.documentElement.style.overflow = '';
          document.title = '活动与策展 · Fan Wenbo';
        }
      }
    });
    if (to) {
      setRoomChrome(true);
      updateInfo();
      mountDepth();
      focusWithoutScroll($('scene-title'));
    } else {
      window.venuePassage.focus(previousDoor || from?.key);
    }
  }

  async function advance(to) {
    const from = current;
    const oldLayer = stage.firstElementChild;
    const nextLayer = await getLayer(to.key,to.i);
    $('near').hidden = true;
    $('door-ahead').hidden = true;
    room.querySelector('.about').classList.add('moving');
    stage.append(nextLayer);
    await window.moveBetweenScenes({project:to.key, from:from.i, to:to.i, oldLayer, newLayer:nextLayer,
      direction:to.i-from.i, reduce:reduced.matches});
    depth?.destroy();
    depth = null;
    oldLayer.remove();
    modePhoto = nextLayer.firstChild;
    current = to;
    updateInfo();
    room.querySelector('.about').classList.remove('moving');
    mountDepth();
  }

  // Browser back/forward can change the route while a film-like transition is running.
  async function reconcile() {
    if (busy) { requestPending = true; return; }
    busy = true;
    try {
      const to = readRoute();
      if ($('detail').open) $('detail').close();
      if (to?.key !== current?.key) await crossBoundary(to);
      else if (to && current.i !== to.i) await advance(to);
    } catch (error) {
      room.querySelector('.about').classList.remove('moving');
      console.error(error);
      $('status').textContent = '图片加载失败，请重新进入现场。';
      room.hidden = !current;
      if (!current) {
        lobby.inert = false;
        document.documentElement.style.overflow = '';
      }
    } finally {
      busy = false;
      updatePoint();
      if (requestPending) { requestPending=false; reconcile(); }
    }
  }

  function detail(closeup) {
    if (!current || busy) return;
    window.openVenueDetail({image:modePhoto,scene:window.venueScenes[current.key][current.i],focusPoint:closeup ? projects[current.key].points[current.i] : null});
  }
  $('prev').onclick = () => changeBy(-1);
  $('next').onclick = () => changeBy(1);
  $('leave').onclick = leave;
  $('door-ahead').onclick = () => changeBy(1);
  reduced.addEventListener('change', () => { if (current && !busy) mountDepth(); });
  $('inspect').onclick = () => detail(false);
  $('near').onclick = () => detail(true);
  window.addEventListener('hashchange',reconcile);
  window.addEventListener('resize',updatePoint);
  window.addEventListener('keydown',e => {
    if (!current || busy || $('detail').open || e.altKey || e.metaKey || e.ctrlKey) return;
    if (['ArrowRight','ArrowDown','PageDown'].includes(e.key)) { e.preventDefault(); changeBy(1); }
    if (['ArrowLeft','ArrowUp','PageUp'].includes(e.key)) { e.preventDefault(); changeBy(-1); }
    if (e.key==='Escape') leave();
  });
  // Treat one trackpad gesture, including its momentum, as one visit to the next stop.
  let wheelSum=0, lastWheel=-Infinity, consumed=false;
  room.addEventListener('wheel',e=>{
    if (e.ctrlKey || $('detail').open) return;
    e.preventDefault();
    const t = performance.now();
    if (t-lastWheel>190) { consumed=false; wheelSum=0; }
    lastWheel=t;
    if (busy || consumed) return;
    const delta = Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
    wheelSum += delta*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1);
    if (Math.abs(wheelSum)>=45) { consumed=true; changeBy(Math.sign(wheelSum)); }
  },{passive:false});
  let touchStart = null;
  room.addEventListener('touchstart', e=>{
    touchStart = !busy && e.touches.length===1 && !e.target.closest('button') ? [e.touches[0].clientX,e.touches[0].clientY] : null;
  },{passive:true});
  room.addEventListener('touchcancel',()=>{touchStart=null;});
  room.addEventListener('touchend',e=>{
    if (!touchStart || busy) return;
    const dx=touchStart[0]-e.changedTouches[0].clientX, dy=touchStart[1]-e.changedTouches[0].clientY;
    touchStart=null;
    if (Math.abs(dy) > 48 && Math.abs(dy) > Math.abs(dx) * 1.15) changeBy(Math.sign(dy));
  },{passive:true});
  reconcile();
})();
