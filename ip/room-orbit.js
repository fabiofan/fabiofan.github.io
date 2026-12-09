/* Moving and settled ice share one set of photographs, floor and light. */
window.PortfolioRoomOrbit = (() => {
  const assets = '/media/room-orbit/';
  const floorArt = '/media/skills-room-empty-floor.webp';
  const duration = 1.60;
  const boxes = [
    {name:'lovart', end:[1144,534,210,212], impact:1.031, flight:.197, rebound:2.8, turn:-1, floor:true},
    {name:'gemini', end:[1348,532,224,216], impact:.879, flight:.219, rebound:2.1, turn:1, floor:true},
    {name:'canva', end:[1565,527,274,226], impact:.991, flight:.267, rebound:1.4, turn:-1, floor:true},
    {name:'mj', end:[1143,335,211,212], impact:1.164, flight:.211, rebound:2.2, turn:1},
    {name:'codex', end:[1347,330,224,215], impact:1.126, flight:.225, rebound:1.7, turn:-1},
    {name:'procreate', end:[1565,298,273,240], impact:1.203, flight:.258, rebound:1.3, turn:1},
    {name:'vibe', end:[1240,88,498,254], impact:1.403, flight:.276, rebound:1.0, turn:-1}
  ];
  function clamp(t) { return Math.max(0,Math.min(t,1)); }
  function ramp(time,start,end) {
    const t=clamp((time-start)/(end-start));
    return t*t*(3-2*t);
  }
  function px(number) { return number.toFixed(2)+'px'; }
  function make(className,parent) {
    const node=document.createElement('div');
    node.className=className;
    parent.append(node);
    return node;
  }
  function cssImage(url) { return 'url("'+url+'")'; }
  function iceArt(box) { return assets+box.name+'-final.webp'; }
  function setRect(element,x,y,w,h) {
    element.style.left=px(x);
    element.style.top=px(y);
    element.style.width=px(w);
    element.style.height=px(h);
  }
  function decode(src) {
    const image=new Image();
    image.src=src;
    return image.decode();
  }

  function mount(stage) {
    const sticky=stage.closest('.hero-sticky');
    const root=make('room-orbit',stage);
    stage.prepend(root);
    root.setAttribute('aria-hidden','true');
    const floor=make('room-orbit-floor',root);
    floor.style.backgroundImage=cssImage(floorArt);
    const spotlight=make('room-orbit-flare',root);
    const beam=make('room-orbit-beam',spotlight);
    const ignition=make('room-orbit-ignition',root);
    const reflections=make('room-orbit-reflections',root);
    const cubes=make('room-orbit-cubes',root);
    const moving=boxes.map(box=>{
      const sprite=make('room-orbit-ice',cubes);
      const art=cssImage(iceArt(box));
      sprite.dataset.iceName=box.name;
      sprite.style.setProperty('--ice-art',art);
      const reflection=box.floor?make('room-orbit-reflection',reflections):null;
      const contact=box.floor?make('room-orbit-contact',reflections):null;
      reflection?.style.setProperty('--ice-art',art);
      return {box,sprite,reflection,contact};
    });
    let view;
    let light;
    let ready=false;
    let disposed=false;
    let currentTime=duration;
    const loading=Promise.all([floorArt,...boxes.map(iceArt)].map(decode))
      .then(()=>{
        if (disposed) return;
        ready=true;
        if (view) draw(currentTime);
        stage.setAttribute('data-orbit-ready','');
      }).catch(()=>{});

    function layout(viewport,wall,matte) {
      view={viewport,wall};
      const {x,y,scale}=wall;
      setRect(floor,x,y,1920*scale,1080*scale);
      floor.style.setProperty('--room-mask',matte.mask);
      floor.style.clipPath=matte.clip;
      const focusX=x+1492*scale;
      const focusY=y+747*scale;
      const sourceX=focusX-Math.min(viewport.width*.045,62);
      const sourceY=-viewport.height*.095;
      const spread=Math.max(viewport.width*.18,735*scale);
      const dx=focusX-sourceX,dy=focusY-sourceY;
      setRect(beam,sourceX,sourceY-spread*.5,Math.hypot(dx,dy),spread);
      beam.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
      const entryX=sourceX+dx*(-sourceY/dy);
      const haloWidth=Math.min(240,Math.max(96,spread*.39));
      const haloHeight=Math.min(63,Math.max(31,viewport.height*.075));
      setRect(ignition,entryX-haloWidth*.5,-haloHeight*.12,haloWidth,haloHeight);
      spotlight.style.setProperty('--ray-x',px(focusX));
      spotlight.style.setProperty('--ray-y',px(focusY));
      spotlight.style.setProperty('--pool-width',px(spread*.64));
      light={sourceX,sourceY,dx,dy,spread};
      for (const {box,sprite,reflection,contact} of moving) {
        const [cx,cy,w,h]=box.end;
        setRect(sprite,x+cx*scale,y+cy*scale,w*scale,h*scale);
        if (!reflection) continue;
        const bottom=y+(cy+h-1)*scale;
        setRect(reflection,x+cx*scale,bottom,w*scale,h*scale*1.05);
        setRect(contact,x+(cx+w*.015)*scale,bottom-h*.026*scale,w*.97*scale,h*.077*scale);
      }
      if (ready || root.hasAttribute('data-running')) draw(currentTime);
    }

    function frameLens(time) {
      const exit=ramp(time,0,.425);
      const glow=1-ramp(time,.14,.43);
      sticky.style.setProperty('--about-lens-y',px(-view.viewport.height*.98*exit));
      sticky.style.setProperty('--about-lens-opacity',glow.toFixed(3));
    }

    function frameIce(item,time,intensity) {
      const {box,sprite,reflection,contact}=item;
      const {viewport,wall}=view;
      const {x,y,scale}=wall;
      const {end:[cx,cy,w,h],impact,turn,flight,rebound}=box;
      const start=impact-flight;
      const visible=time>=start;
      sprite.style.visibility=visible?'visible':'hidden';
      if (!visible) {
        if (reflection) reflection.style.opacity=contact.style.opacity='0';
        return;
      }

      const travel=clamp((time-start)/flight);
      const landing=clamp((time-impact)/.102);
      const drop=-(y+(cy+h)*scale+viewport.height*.10)*(1-travel*travel);
      const bounce=Math.sin(Math.PI*landing)*rebound*scale;
      const drift=1-ramp(time,start,impact-.022);
      const tilt=turn*4.2*drift;
      const shift=drop-bounce;
      sprite.style.transform='translate3d('+px(turn*w*.045*scale*drift)+','+px(shift)+',0) rotate('+tilt.toFixed(2)+'deg)';
      sprite.dataset.yaw=tilt.toFixed(2);

      // Sample the cone where this cube is now, rather than lighting its final slot.
      const depth=clamp((y+(cy+h*.24)*scale+shift-light.sourceY)/light.dy);
      const axis=light.sourceX+light.dx*depth;
      const center=x+(cx+w*.5)*scale;
      const width=light.spread*.36*depth+w*.39*scale;
      const distance=(center-axis)/width;
      const glare=intensity*(.17+.74*Math.exp(-distance*distance*1.18));
      sprite.style.setProperty('--ice-warmth',glare.toFixed(3));
      sprite.style.setProperty('--lit-edge',axis<center?'28%':'69%');
      sprite.style.setProperty('--ice-value',(.80+.20*intensity).toFixed(3));

      if (!reflection) return;
      const gap=-shift;
      const near=Math.exp(-gap/(h*.37*scale));
      reflection.style.transform='translate3d(0,'+px(gap*.58)+',0) skewX('+(-turn*tilt*.48).toFixed(2)+'deg)';
      reflection.style.opacity=(near*(.22+.37*intensity)).toFixed(3);
      reflection.style.setProperty('--reflection-warmth',(glare*.32).toFixed(3));
      contact.style.opacity=(intensity*Math.exp(-gap/(h*.053*scale))*.91).toFixed(3);
      contact.style.setProperty('--contact-amber',(glare*.34).toFixed(3));
    }

    function draw(time) {
      const filament=ramp(time,.443,.508);
      const hotCore=ramp(time,.463,.538)*(1-ramp(time,.553,.703));
      const reach=24+76*ramp(time,.483,.697);
      const beamLevel=ramp(time,.477,.713);
      const floorLight=ramp(time,.594,.765);
      const poolLight=ramp(time,.623,.767);
      const intensity=ramp(time,.542,.759);
      root.style.setProperty('--orbit-blackout',ramp(time,.355,.485).toFixed(3));
      ignition.style.opacity=(filament*(.47+.42*hotCore)).toFixed(3);
      beam.style.setProperty('--cone-core',Math.max(0,reach-28).toFixed(2)+'%');
      beam.style.setProperty('--cone-tip',reach.toFixed(2)+'%');
      floor.style.opacity=(floorLight*.94).toFixed(3);
      spotlight.style.opacity=beamLevel.toFixed(3);
      spotlight.style.setProperty('--pool-light',poolLight.toFixed(3));
      for (const item of moving) frameIce(item,time,intensity);
    }
    function render(time) {
      if (!view) return;
      currentTime=time;
      root.setAttribute('data-running','');
      root.dataset.time=time.toFixed(3);
      frameLens(time);
      draw(time);
    }
    function hide() {
      currentTime=duration;
      root.removeAttribute('data-running');
      sticky.style.removeProperty('--about-lens-y');
      sticky.style.removeProperty('--about-lens-opacity');
      if (view && ready) draw(duration);
    }
    function destroy() {
      disposed=true;
      hide();
      stage.removeAttribute('data-orbit-ready');
      root.remove();
    }
    return {duration,layout,render,hide,destroy,ready:()=>ready,loading};
  }
  return {mount};
})();
