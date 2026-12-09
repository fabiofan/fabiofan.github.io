/* Source coordinates are on the 1920 × 1080 approval plate. The logo artwork
   and its hover light always share this one transform. */
window.PortfolioSkillsRoom = (() => {
  const faces = [
    {name:'Vibe Coding', x:1467, y:216, w:416, h:190},
    {name:'Midjourney', x:1254, y:446, w:190, h:181},
    {name:'CodeX',      x:1461, y:436, w:190, h:183},
    {name:'ProCreate',  x:1678, y:424, w:204, h:190},
    {name:'Lovart',     x:1254, y:638, w:190, h:185},
    {name:'Gemini',     x:1462, y:638, w:193, h:185},
    {name:'Canva',      x:1678, y:638, w:205, h:191}
  ];
  // Studio crop used to keep the ice at the same scale while centering its stack.
  const subject = {x:953, y:65, width:888, height:712};
  function mount(stage) {
    const sticky=stage.closest('.hero-sticky');
    const plane=stage.querySelector('.skills-room-plane');
    const lights=Array.from(stage.querySelectorAll('.skills-room-light'));
    const reduced=window.matchMedia('(prefers-reduced-motion:reduce)');
    const atlas=new Image();
    let disposed=false;
    atlas.src=stage.dataset.illuminationSrc;
    atlas.decode().then(()=>{
      if (!disposed) plane.style.setProperty('--skill-artwork','url("'+atlas.src+'")');
    }).catch(()=>{}); // The poster stays readable if the interaction artwork is unavailable.
    lights.forEach((light,index)=>{
      const face=faces[index];
      light.style.left=(face.x-256)/19.2+'%';
      light.style.top=(face.y-128)/10.8+'%';
      light.style.setProperty('--tile-x',(100*index/(faces.length-1))+'%');
    });
    const header=sticky.querySelector('.site-header');
    const article=sticky.querySelector('.experience-copy');
    const poster=plane.querySelector('img');
    const orbit=window.PortfolioRoomOrbit.mount(stage);
    let wallView, viewport;
    function smooth(value) {
      const t=Math.min(1,Math.max(0,value));
      return t*t*(3-2*t);
    }
    function sideExposure(gap) {
      return smooth((gap+8)/32);
    }
    function featherSides(left, right, trim) {
      // When both masks are composited on a scaled video, some renderers leave
      // a sliver at the texture edge. Clip inside the fully transparent part.
      const leftTrim=trim ? Math.min(.55,left*.12) : 0;
      const rightTrim=trim ? Math.min(.55,right*.12) : 0;
      const leftClear=leftTrim ? Math.min(left,leftTrim+.15) : 0;
      const rightClear=rightTrim ? Math.min(right,rightTrim+.15) : 0;
      const mask='linear-gradient(90deg,transparent '+leftClear.toFixed(2)+'%,#000 '+
        left.toFixed(2)+'%,#000 '+(100-right).toFixed(2)+'%,transparent '+(100-rightClear).toFixed(2)+'%)';
      const clip=leftTrim || rightTrim ? 'inset(0 '+rightTrim.toFixed(2)+'% 0 '+leftTrim.toFixed(2)+'%)' : '';
      return {mask,clip};
    }
    function frameMatte(x, y, scale) {
      const portrait=viewport.width<=viewport.height;
      const sourceRight=x+1920*scale;
      const sourceBottom=y+1080*scale;
      const topFade=2.4+10*sideExposure(y);
      const floorGap=sideExposure(viewport.height-sourceBottom);
      const floorFade=portrait ? 16+4*floorGap : 10+8*floorGap;
      const vertical='linear-gradient(transparent,#000 '+topFade.toFixed(2)+'%,#000 '+
        (100-floorFade).toFixed(2)+'%,transparent 100%)';
      const depth=portrait ? 7 : 6;
      const left=depth*sideExposure(x);
      const right=depth*sideExposure(viewport.width-sourceRight);
      if (left>.05 || right>.05) {
        const sides=featherSides(left,right,true);
        return {mask:sides.mask+','+vertical,clip:sides.clip};
      }
      return {mask:vertical,clip:''};
    }

    let frame=0, active=-1, touch=null, tapped=null, fadeTimer=0;

    let viewFrame=0, currentView=0, targetView=0, previousTime=0;
    function paintView() {
      const light=lights[active];
      if (!light) return;
      light.style.setProperty('--view-row',currentView<0?'0%':'100%');
      light.style.setProperty('--view-weight',Math.abs(currentView).toFixed(3));
    }
    function easeView(time) {
      viewFrame=0;
      const elapsed=Math.min(80,Math.max(1,time-previousTime));
      previousTime=time;
      currentView+=(targetView-currentView)*(1-Math.exp(-elapsed/32));
      if (Math.abs(targetView-currentView)<.003) currentView=targetView;
      paintView();
      if (currentView!==targetView) viewFrame=requestAnimationFrame(easeView);
    }
    function show(index, strength=1, view=0, snap=false) {
      if (active!==index) {
        lights[active]?.removeAttribute('data-active');
        cancelAnimationFrame(viewFrame);
        viewFrame=0;
        active=index;
        currentView=targetView=0;
        paintView();
      }
      if (index<0) return;
      const light=lights[index];
      light.style.setProperty('--emission',strength.toFixed(3));
      light.setAttribute('data-active','');
      targetView=view;
      if (snap || reduced.matches) {
        cancelAnimationFrame(viewFrame);
        viewFrame=0;
        currentView=targetView;
        paintView();
      } else if (currentView!==targetView && !viewFrame) {
        previousTime=performance.now();
        viewFrame=requestAnimationFrame(easeView);
      }
    }
    function clear() {
      window.clearTimeout(fadeTimer);
      fadeTimer=0;
      touch=null;
      tapped=null;
      show(-1);
    }
    function layout() {
      frame=0;
      const box=stage.getBoundingClientRect();
      if (!box.width || !box.height) return;
      viewport={width:box.width,height:box.height};
      let scale,x,y;
      if (box.width<=box.height) {
        const top=header.getBoundingClientRect().bottom-box.top+5;
        const bottom=article.getBoundingClientRect().top-box.top-6;
        const slot=Math.max(80, bottom-top);
        scale=Math.min((box.width-24)/subject.width,slot/subject.height);
        x=box.width*.5-1492*scale;
        y=top+slot*.5-(subject.y+subject.height*.5)*scale;
      } else {
        const nav=header.querySelector('nav');
        const visibleHeader=(nav || header).getBoundingClientRect().bottom-box.top;
        const artTop=Math.min(box.height*.105,visibleHeader+8);
        const artBottom=box.height-Math.max(20,box.height*.059);
        const copyRight=article.getBoundingClientRect().right-box.left;
        const roomWidth=box.width-Math.min(box.width*.54,copyRight)-12;
        const fill=Math.max(box.width/1920,box.height/1080);
        scale=Math.min(fill, (artBottom-artTop)/subject.height, roomWidth/(1920-subject.x));
        x=box.width-1920*scale;
        const minY=artTop-subject.y*scale;
        const maxY=artBottom-(subject.y+subject.height)*scale;
        y=Math.max(minY,Math.min(maxY,(box.height-1080*scale)*.42));
      }
      wallView={x,y,scale};
      Object.assign(plane.style,{width:1920*scale+'px',height:1080*scale+'px',
        left:x+'px',top:y+'px'});
      const matte=frameMatte(x,y,scale);
      poster.style.setProperty('--room-mask',matte.mask);
      poster.style.clipPath=matte.clip;
      stage.style.setProperty('--room-horizon',(y+744*scale)+'px');
      stage.style.setProperty('--room-wall-height',1080*scale+'px');
      stage.style.setProperty('--room-wall-top',y+'px');
      orbit.layout(viewport,wallView,matte);
      clear();
    }
    function play(reverse,onProgress,onFinish) {
      let started=false, stopped=false, pending=0, elapsed=0, previous=null, lastBucket=-1;
      const length=orbit.duration*1000;
      function render(progress) {
        const position=reverse?1-progress:progress;
        stage.dataset.transport=reverse?'backward':'forward';
        orbit.render(position*orbit.duration);
        const bucket=Math.round(progress*100);
        if (lastBucket!==bucket) {lastBucket=bucket;onProgress(progress);}
      }
      function tick(now) {
        pending=0;
        if (stopped || document.hidden) return;
        if (previous!==null) elapsed+=now-previous;
        previous=now;
        const progress=Math.min(1,elapsed/length);
        render(progress);
        if (progress===1) {stopped=true;onFinish();}
        else pending=requestAnimationFrame(tick);
      }
      function visibility() {
        cancelAnimationFrame(pending);
        pending=0;
        previous=null;
        if (started && !stopped && !document.hidden) pending=requestAnimationFrame(tick);
      }
      function begin() {
        if (started || stopped) return;
        started=true;
        render(0);
        visibility();
      }
      const timeout=setTimeout(()=>{
        if (started || stopped) return;
        if (orbit.ready()) {begin();return;}
        stopped=true;
        onProgress(1);
        onFinish();
      },650);
      orbit.loading.then(()=>{
        if (!orbit.ready()) return;
        clearTimeout(timeout);
        begin();
      });
      document.addEventListener('visibilitychange',visibility);
      return ()=>{
        stopped=true;
        clearTimeout(timeout);
        cancelAnimationFrame(pending);
        document.removeEventListener('visibilitychange',visibility);
        stage.removeAttribute('data-transport');
        orbit.hide();
      };
    }

    function queueLayout() {
      if (!frame) frame=requestAnimationFrame(layout);
    }
    function hit(event) {
      if (!stage.hasAttribute('data-interactive') ||
          event.target.closest('a,nav,.experience-copy,.scene-dots,.hero-footer,.skip-story')) return null;
      const box=plane.getBoundingClientRect();
      if (!box.width || !box.height) return null;
      const x=(event.clientX-box.left)*1920/box.width;
      const y=(event.clientY-box.top)*1080/box.height;
      const index=faces.findIndex(f=>Math.abs(x-f.x)<f.w/2 && Math.abs(y-f.y)<f.h/2);
      if (index<0) return null;
      const face=faces[index];
      const distance=Math.hypot((x-face.x)/face.w,(y-face.y)/face.h);
      const fixedView=reduced.matches || event.pointerType!=='mouse';
      const offset=Math.min(1,Math.max(-1,2*(x-face.x)/face.w));
      const view=fixedView || Math.abs(offset)<.02?0:offset;
      return {index,strength:fixedView?1:1-Math.min(.12,distance*.18),view};
    }
    function track(event) {
      if (!event.isPrimary || (event.pointerType!=='mouse' && !touch)) return;
      const next=hit(event);
      show(next?.index??-1,next?.strength,next?.view,event.pointerType!=='mouse');
    }
    function down(event) {
      if (!event.isPrimary) return;
      clear();
      const next=hit(event);
      if (!next) return;
      if (event.pointerType!=='mouse') {
        touch={id:event.pointerId,index:next.index,x:event.clientX,y:event.clientY};
      }
      show(next.index,next.strength,next.view,event.pointerType!=='mouse');
    }
    function up(event) {
      if (!touch || touch.id!==event.pointerId) return;
      const origin=touch;
      touch=null;
      const next=hit(event);
      if (origin.index!==next?.index || Math.hypot(event.clientX-origin.x,event.clientY-origin.y)>12) {
        clear(); return;
      }
      // The full-screen advance button sits above the scene. A tap on the
      // actual ice face previews that skill rather than following the button.
      tapped={x:event.clientX,y:event.clientY,until:performance.now()+850};
      show(next.index,next.strength,next.view,event.pointerType!=='mouse');
      fadeTimer=window.setTimeout(clear,820);
    }
    function captureClick(event) {
      if (!tapped || !event.detail || performance.now()>tapped.until ||
          !event.target.closest('.scene-advance-surface') ||
          Math.hypot(event.clientX-tapped.x,event.clientY-tapped.y)>14) return;
      tapped=null;
      event.preventDefault();
      event.stopPropagation();
    }
    function leave(event) {
      if (event.pointerType==='mouse' || touch) clear();
    }
    const sizes=new ResizeObserver(queueLayout);
    [stage,header,article].forEach(element=>sizes.observe(element));
    sticky.addEventListener('pointermove',track,{passive:true});
    sticky.addEventListener('pointerdown',down,{passive:true});
    sticky.addEventListener('pointerup',up,{passive:true});
    sticky.addEventListener('pointercancel',clear,{passive:true});
    sticky.addEventListener('click',captureClick,true);
    sticky.addEventListener('pointerleave',leave,{passive:true});
    window.addEventListener('blur',clear);
    layout();
    return {layout,clear,play,destroy(){
      disposed=true;
      clear();
      sizes.disconnect();
      orbit.destroy();
      if (frame) cancelAnimationFrame(frame);
      sticky.removeEventListener('pointermove',track);
      sticky.removeEventListener('pointerdown',down);
      sticky.removeEventListener('pointerup',up);
      sticky.removeEventListener('pointercancel',clear);
      sticky.removeEventListener('click',captureClick,true);
      sticky.removeEventListener('pointerleave',leave);
      window.removeEventListener('blur',clear);
    }};
  }
  // Let native scrolling within a tall career disclosure consume the gesture.
  function scrollableHistory(target) {
    if (!(target instanceof Element) || !target.closest('.experience-copy')) return null;
    for(let el=target;el && !el.classList.contains('hero-sticky');el=el.parentElement) {
      if(el.scrollHeight>el.clientHeight+2 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    }
    return null;
  }
  return {faces,mount,scrollableHistory};
})();
