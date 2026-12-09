/* The original reference artwork is 1920 × 1080. Keep the outer glass fixed
   around one registered film, in either direction of navigation. */
window.PeepholeStage = (() => {
  'use strict';
  const cx = 950, cy = 533;
  const crop = {left:438, top:2, width:1024, height:1058};
  const tileBox = [516.2,78.3,870,907.5];
  const fallbackPoster = '/ip/ip-near.webp';
  const inner = new Path2D();
  inner.ellipse(cx,cy,416,431,0,0,Math.PI*2);
  const clamp = t => Math.max(0,Math.min(1,t));
  const mix = (a,b,t) => a+(b-a)*t;

  async function loadBitmap(path) {
    const response=await fetch('/ip/'+path);
    if (!response.ok) throw new Error('Unavailable peephole image '+path);
    return createImageBitmap(await response.blob());
  }
  async function readFilm(file) {
    const response = await fetch('/ip/film/'+file);
    if (!response.ok) throw new Error('Unavailable peephole film '+file);
    return response.json();
  }
  async function loadClip(file) {
    const clip = await readFilm(file);
    const sheets = await Promise.all(clip.sheets.map(sheet=>loadBitmap('film/'+sheet)));
    return {...clip,sheets};
  }
  let assetsPromise;
  function loadAssets(coverPhoto) {
    if (!assetsPromise) assetsPromise = (async()=>{
      const assets={stars:null};
      // Ambient twinkles can arrive after both the initial focus and navigation.
      // The static gold artwork is already present in the portrait.
      loadBitmap('star-shine.webp').then(atlas=>{
        assets.stars=PeepholeStars.fromAtlas(atlas);
      }).catch(()=>{});
      const [glide,poster] = await Promise.all([
        loadClip('clip.json?v=20261209-web'),coverPhoto.decode().then(()=>createImageBitmap(coverPhoto))
      ]);
      return Object.assign(assets,{glide,poster});
    })().catch(error=>{assetsPromise=null;throw error;});
    return assetsPromise;
  }
  function paintTile(g,clip,index) {
    const perSheet = clip.columns*clip.rows, slot = index%perSheet;
    const [w,h] = clip.tile;
    g.save();g.clip(inner);
    g.drawImage(clip.sheets[Math.floor(index/perSheet)],
      (slot%clip.columns)*w,Math.floor(slot/clip.columns)*h,w,h,...tileBox);
    g.restore();
  }

  function mount(canvas) {
    const optics=canvas.parentElement, stage=optics.parentElement;
    const poster=stage.querySelector('.ip-poster'), coverPhoto=stage.querySelector('.cover-photo');
    const lettering=stage.querySelector('.glass-host');
    const destroyGlass=window.PortfolioGlass?.mount(lettering);
    const light=window.PeepholeLight?.mount(optics);
    const gaze=window.PeepholeGaze?.mount(optics);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const g=canvas.getContext('2d'), shell=document.createElement('canvas');
    const shellCtx=shell.getContext('2d');
    const model={position:0,cover:1};
    let width=0,height=0,artRatio=0,aperture,coverAperture,originX=0,originY=0;
    let visible=true, destroyed=false,failed=false,assets,options,motion,playing;
    let sparkle=0, lastTick=0, started=0, lastBucket=-1;
    let lastFrame=-1,lastStars='',lastCover=-1,lastTransform='',lastSurface='',shellReady=false,shellPrepared=false;
    let firstFocusFrame=0;
    let pendingAction=null,assetWait=0;
    canvas.style.transformOrigin='0 0';

    // Keep the blurred inner layer in the very first paint. Start its clock
    // only after the shared source photograph can actually be displayed.
    function finishFocus() {
      stage.dataset.coverFocus='done';
      render();
    }
    function onFocusEnd(event) {
      if (event.animationName==='peephole-cover-focus') finishFocus();
    }
    optics.addEventListener('animationend',onFocusEnd);
    if (reduced.matches) finishFocus();
    else if (!stage.dataset.coverFocus) coverPhoto.decode().then(()=>{
      if (destroyed || stage.dataset.coverFocus) return;
      firstFocusFrame=requestAnimationFrame(()=>{
        firstFocusFrame=requestAnimationFrame(()=>{
          firstFocusFrame=0;
          if (!destroyed && !stage.dataset.coverFocus) stage.dataset.coverFocus='pulling';
        });
      });
    }).catch(finishFocus);

    function focusLead() {
      if (stage.dataset.coverFocus==='done') return 0;
      stage.dataset.coverFocus='pulling';
      const focus=optics.getAnimations({subtree:true}).find(a=>a.animationName==='peephole-cover-focus');
      if (!focus) return 0;
      const left=Math.max(0,1550-(focus.currentTime??0));
      const settle=Math.min(left,190);
      if (settle>0) focus.updatePlaybackRate(left/settle);
      return settle/1000;
    }
    function surface(name) {
      if (lastSurface!==name) { stage.dataset.surface=name; lastSurface=name; }
    }
    function styleCover(value) {
      // Leave the lens clear for the character's full-body approach.
      const t=clamp((value-.32)/.68);
      const opacity=t*t*(3-2*t);
      if (lastCover===opacity) return;
      lettering.style.opacity=String(opacity);
      lettering.style.visibility=opacity===0?'hidden':'visible';
      lastCover=opacity;
    }
    function prepareShell() {
      if (shellPrepared || !assets || !artRatio) return;
      shellCtx.setTransform(artRatio,0,0,artRatio,-crop.left*artRatio,-crop.top*artRatio);
      shellCtx.clearRect(crop.left,crop.top,crop.width,crop.height);
      shellCtx.drawImage(assets.poster,0,0);
      shellPrepared=true;
    }
    function makeShell() {
      prepareShell();
      g.setTransform(1,0,0,1,0,0);
      g.clearRect(0,0,canvas.width,canvas.height);
      g.drawImage(shell,0,0);
      g.setTransform(artRatio,0,0,artRatio,-crop.left*artRatio,-crop.top*artRatio);
      lastFrame=-1; lastStars=''; shellReady=true;
    }
    // Restore just the changing region from the static shell, including its
    // antialiased edge. Backing-store and screen coordinates are independent.
    function restore(x,y,w,h) {
      const sx=Math.floor((x-crop.left)*artRatio),sy=Math.floor((y-crop.top)*artRatio);
      const sw=Math.ceil((x+w-crop.left)*artRatio)-sx,sh=Math.ceil((y+h-crop.top)*artRatio)-sy;
      g.save();g.setTransform(1,0,0,1,0,0);
      g.clearRect(sx,sy,sw,sh);g.drawImage(shell,sx,sy,sw,sh,sx,sy,sw,sh);g.restore();
    }
    function render(startGlide=false) {
      if (!width || !height || destroyed) return;
      const {position,cover}=model;
      const x=mix(aperture.x,coverAperture.x,cover);
      const y=mix(aperture.y,coverAperture.y,cover);
      const scale=mix(aperture.scale,coverAperture.scale,cover);
      styleCover(cover);
      light?.place(x,y,scale);
      const onCover=position===0 && cover===1 && !startGlide;
      if (gaze) {
        const focusedCover=onCover && stage.dataset.coverFocus==='done' && visible &&
          !document.hidden && !options?.paused && !options?.reduced && !reduced.matches;
        if (focusedCover) gaze.place({x,y,scale,originX,originY,width,height,centerX:cx,centerY:cy});
        gaze.setState(focusedCover,focusedCover && !playing);
      }
      if (!assets || !g) {
        if (onCover) surface('cover');
        return;
      }
      const transform='translate3d('+(x-(cx-crop.left)*scale)+'px,'+(y-(cy-crop.top)*scale)+'px,0) scale('+scale/artRatio+')';
      if (lastTransform!==transform) { canvas.style.transform=transform; lastTransform=transform; }
      if (onCover) {
        if (lastSurface!=='cover' || shellReady) {
          g.setTransform(1,0,0,1,0,0);
          g.clearRect(0,0,canvas.width,canvas.height);lastStars='';shellReady=false;
        }
        g.setTransform(artRatio,0,0,artRatio,-crop.left*artRatio,-crop.top*artRatio);
        paintStars(true);
        surface('cover');
        return;
      }
      if (!shellReady) makeShell();
      const clip=assets.glide;
      const index=Math.round(clamp(position)*(clip.count-1));
      if (lastFrame!==index) {
        restore(...tileBox);
        paintTile(g,clip,index);
        lastFrame=index;
      }
      paintStars(false);
      surface('film');
    }
    function paintStars(onCover) {
      if (!assets.stars) return;
      const state={clock:(performance.now()-started)/1000,opening:1,position:model.position,
        reduced:options?.reduced||reduced.matches,small:width<=700};
      const levels=PeepholeStars.levels(state),signature=levels.join(',');
      if (lastStars===signature) return;
      for (const {tile,x,y} of assets.stars) {
        if (onCover) g.clearRect(x-1,y-1,tile.width+2,tile.height+2);
        else restore(x,y,tile.width,tile.height);
      }
      PeepholeStars.draw(g,assets.stars,state,levels);
      lastStars=signature;
    }
    function settled(scene) {
      model.position=scene;model.cover=scene===0?1:0;
      canvas.dataset.beat=['idle','observe','experience'][scene];
      canvas.dataset.progress=String(scene===0?0:1);
      if (scene>0 || options?.reduced || reduced.matches) finishFocus();
      if (scene>0 && (failed || !assets || !g)) poster.src=fallbackPoster;
      render();
    }
    function twinkle(timestamp) {
      sparkle=0;
      if (destroyed || document.hidden || !visible || options?.paused || options?.reduced || reduced.matches) return;
      if (timestamp-lastTick>42) {render();lastTick=timestamp;}
      sparkle=requestAnimationFrame(twinkle);
    }
    function syncPlayback() {
      const pause=Boolean(options?.paused||document.hidden||!visible);
      motion?.paused(pause);
      if (gaze && pause) gaze.setState(false,false);
      if (sparkle) cancelAnimationFrame(sparkle);
      sparkle=0;
      if (!pause && !motion && assets && g && !options?.reduced && !reduced.matches) {
        sparkle=requestAnimationFrame(twinkle);
      }
    }
    function clearAssetWait() {
      clearTimeout(assetWait);
      pendingAction=null;
    }

    function finishWithPoster(action) {
      clearAssetWait();
      playing=null;
      settled(action.to);
      options.onProgress(1);
      options.onFinish();
      syncPlayback();
    }

    function transition(action) {
      if (playing===action && motion && !options.reduced && !reduced.matches) return;
      motion?.kill();motion=null;playing=action;lastBucket=-1;
      if (failed || !g || options.reduced || reduced.matches) {
        finishWithPoster(action);
        return;
      }
      if (!assets) {
        if (pendingAction!==action) {
          clearAssetWait();
          pendingAction=action;
          if (action.to>0) poster.src=fallbackPoster;
          assetWait=setTimeout(()=>{
            if (!destroyed && options?.active===action) finishWithPoster(action);
          },6500);
        }
        render();
        return;
      }
      clearAssetWait();
      const from=action.from,to=action.to;
      model.position=from; model.cover=from===0?1:0;
      canvas.dataset.beat=action.index===0?'approach':'experience';
      const lead=from===0?Math.max(focusLead(),gaze?.settle()??0):0;
      const duration=action.index===0?assets.glide.duration/(action.reverse?1.3:1):.60;
      motion=gsap.timeline({
        onUpdate() {
          const progress=motion.progress();
          render();
          const bucket=Math.floor(progress*48);
          if (bucket!==lastBucket) {
            lastBucket=bucket; canvas.dataset.progress=progress.toFixed(3);options.onProgress(progress);
          }
        },
        onComplete() {
          motion=null;playing=null;settled(to);options.onProgress(1);options.onFinish();syncPlayback();
        }
      });
      // The focused poster and the first film frame show the same starting pose.
      if (from===0) motion.call(()=>render(true),[],lead);
      motion.to(model,{position:to,duration,ease:'none'},lead);
      if (from===0 || to===0) motion.to(model,{cover:to===0?1:0,duration,ease:'sine.inOut'},lead);
      syncPlayback();
    }
    function setState(next) {
      options=next;
      if (next.active) transition(next.active);
      else {
        clearAssetWait();
        motion?.kill();motion=null;playing=null;settled(next.scene);
      }
      syncPlayback();
    }

    function resize() {
      const box=stage.getBoundingClientRect();
      width=Math.round(box.width);height=Math.round(box.height);
      originX=box.left;originY=box.top;
      function geometry(element) {
        const b=element.getBoundingClientRect(),scale=b.width/1920;
        return {scale,x:b.x-box.x+cx*scale,y:b.y-box.y+cy*scale};
      }
      aperture=geometry(poster);coverAperture=geometry(coverPhoto);
      const nextRatio=Math.min(1.5,(window.devicePixelRatio||1)*Math.max(aperture.scale,coverAperture.scale));
      if (nextRatio>0 && nextRatio!==artRatio) {
        artRatio=nextRatio;
        canvas.width=shell.width=Math.ceil(crop.width*artRatio);
        canvas.height=shell.height=Math.ceil(crop.height*artRatio);
        canvas.style.width=canvas.width+'px';canvas.style.height=canvas.height+'px';
        shellPrepared=false;shellReady=false;lastStars='';
        prepareShell();
      }
      render();
    }
    resize();
    const sizes=new ResizeObserver(resize);
    sizes.observe(stage);sizes.observe(poster);sizes.observe(coverPhoto);
    const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;syncPlayback();});
    visibility.observe(stage);
    document.addEventListener('visibilitychange',syncPlayback);
    loadAssets(coverPhoto).then(loaded=>{
      if (destroyed) return;
      assets=loaded;started=performance.now();prepareShell();
      if (g) {
        stage.dataset.ready='true';
        canvas.dataset.footage='seedance';canvas.dataset.cut='single-forward-glide';
      }
      render();if (options?.active) transition(options.active);syncPlayback();
    }).catch(error=>{
      if (destroyed) return;
      failed=true;console.error('Peephole artwork could not be prepared.',error);
      if (options?.active) transition(options.active);
      else if (options) settled(options.scene);
    });
    window.portfolioCoverMounted=true;
    if (window.portfolioCoverRequested) {
      delete window.portfolioCoverRequested;
      requestAnimationFrame(()=>{
        if (destroyed || (location.hash && location.hash!=='#home')) return;
        stage.closest('.hero-sticky[data-scene="0"]')?.querySelector('.cover-enter')?.click();
      });
    }
    return {setState,destroy(){
      destroyed=true;
      clearAssetWait();
      if (sparkle) cancelAnimationFrame(sparkle);
      if (firstFocusFrame) cancelAnimationFrame(firstFocusFrame);
      destroyGlass?.();light?.destroy();gaze?.destroy();motion?.kill();sizes.disconnect();visibility.disconnect();
      optics.removeEventListener('animationend',onFocusEnd);
      document.removeEventListener('visibilitychange',syncPlayback);
    }};
  }
  return {mount};
})();
