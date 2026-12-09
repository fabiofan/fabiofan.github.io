/* Camera space uses centimetres. Door jambs, leaves, thresholds, and the image
   planes behind them all share the same vanishing point and near-plane clip. */
(() => {
  'use strict';
  const bays = [
    { x:-226,z:20,colour:'#704a40', light:'#dfb18f',hinge:-1 },
    { x:0,z:-10,colour:'#81765b',light:'#e6cda0',hinge:1 },
    { x:226,z:38,colour:'#555766',light:'#cad6dc',hinge:-1 }
  ];
  const half = 80, high = 235, ceiling = 354, depth = 113;
  const mix = (a,b,t) => a+(b-a)*t;
  const clamp = (v,a=0,b=1) => Math.max(a,Math.min(b,v));
  const ease = t => t*t*(3-2*t);
  const phase = (a,b,t) => ease(clamp((t-a)/(b-a)));
  let atlas = null;
  let lobby;

  function grain() {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 128;
    const ink = tile.getContext('2d'), data = ink.createImageData(128,128);
    let seed = 52193;
    for (let i=0;i<data.data.length;i+=4) {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      const n = seed>>>24;
      data.data[i]=data.data[i+1]=data.data[i+2]=n;
      data.data[i+3]=7;
    }
    ink.putImageData(data,0,0);
    return tile;
  }
  const texture = grain();

  function imageFrom(src,draw) {
    const img = new Image();
    img.addEventListener('load',draw,{once:true});
    img.src = src;
    return img;
  }
  function drawCover(c,img,x,y,w,h,pos='50% 50%') {
    if (!img?.naturalWidth || w<=0 || h<=0) return;
    const [u,v] = pos.split(/\s+/).map(n=>parseFloat(n)/100);
    const s = Math.max(w/img.naturalWidth,h/img.naturalHeight);
    const sw=w/s,sh=h/s;
    c.drawImage(img,(img.naturalWidth-sw)*u,(img.naturalHeight-sh)*(v??.5),sw,sh,x,y,w,h);
  }
  function canvasSurface(canvas) {
    const c = canvas.getContext('2d',{alpha:false});
    const pat = c.createPattern(texture,'repeat');
    let w=0,h=0,cam,f,ox,oy;
    function size() {
      w=canvas.clientWidth; h=canvas.clientHeight;
      const dpi = Math.min(devicePixelRatio||1,1.6,2048/Math.max(w,h,1));
      const nw = Math.max(1,Math.round(w*dpi)), nh=Math.max(1,Math.round(h*dpi));
      if (canvas.width!==nw || canvas.height!==nh) {canvas.width=nw;canvas.height=nh;}
      c.setTransform(nw/Math.max(1,w),0,0,nh/Math.max(1,h),0,0);
    }
    function set(camera) {
      cam=camera; f=h*cam.focal;
      ox=w*.5; oy=h*cam.axis;
    }
    function prep(p) {
      const x=p[0]-cam.x,z=p[2]-cam.z;
      const cos=Math.cos(cam.yaw),sin=Math.sin(cam.yaw);
      return [x*cos-z*sin,p[1]-cam.y,x*sin+z*cos];
    }
    const px = p => [ox+f*p[0]/p[2], oy-f*p[1]/p[2]];
    const project = p => px(prep(p));
    function path(points) {
      let ps=points.map(prep), clipped=[];
      for (let i=0;i<ps.length;i++) {
        const a=ps[i], b=ps[(i+1)%ps.length];
        if (a[2]>=1) clipped.push(a);
        if ((a[2]>=1)!==(b[2]>=1)) {
          const t=(1-a[2])/(b[2]-a[2]);
          clipped.push([mix(a[0],b[0],t),mix(a[1],b[1],t),1]);
        }
      }
      if (clipped.length<3) return false;
      c.beginPath(); clipped.map(px).forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y)); c.closePath();return true;
    }
    function gradient(a,b,stops) {
      const pa=project(a),pb=project(b);
      if (![...pa,...pb].every(Number.isFinite)) return stops[0][1];
      const g=c.createLinearGradient(...pa,...pb);
      for(const stop of stops) g.addColorStop(...stop);
      return g;
    }
    function fill(points,paint,rough=false) {
      if (!path(points)) return;
      c.fillStyle=paint;c.fill();
      if(rough){ c.fillStyle=pat; c.fill(); }
    }
    function line(a,b,colour,weight=1) {
      let qa=prep(a),qb=prep(b);
      if (qa[2]<1 && qb[2]<1) return;
      if (qa[2]<1 || qb[2]<1) {
        const t=(1-qa[2])/(qb[2]-qa[2]);
        const near=[mix(qa[0],qb[0],t),mix(qa[1],qb[1],t),1];
        if (qa[2]<1) qa=near; else qb=near;
      }
      c.beginPath();c.moveTo(...px(qa));c.lineTo(...px(qb));c.lineWidth=weight;c.strokeStyle=colour;c.stroke();
    }
    function face(x1,y1,x2,y2,z,paint,rough=false) {
      fill([[x1,y1,z],[x2,y1,z],[x2,y2,z],[x1,y2,z]],paint,rough);
    }
    function litSpot(x,y,z,rx,ry,stops) {
      if (prep([x,y,z])[2]<2) return;
      const o=project([x,y,z]), a=project([x+rx,y,z]),b=project([x,y+ry,z]);
      const sx=Math.abs(o[0]-a[0]), sy=Math.abs(o[1]-b[1]);
      if (sx<1||sy<1) return;
      c.save(); c.translate(...o);c.scale(sx,sy);
      const g=c.createRadialGradient(0,0,0,0,0,1);
      for (const stop of stops) g.addColorStop(...stop);
      c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
    }
    // Lay the generated photograph's plaster, wood and stone back onto separate
    // architectural planes. UV coordinates below are measured on the vestibule still.
    function material(points,uv,opacity,blend='soft-light') {
      if(!atlas?.naturalWidth || points.some(p=>prep(p)[2] < 3)) return;
      const xy=points.map(project),[u,v,du,dv]=uv;
      const coords=[[u,v],[u+du,v],[u+du,v+dv],[u,v+dv]];
      c.save();c.globalAlpha=opacity;c.globalCompositeOperation=blend;
      for(const tri of [[0,1,2],[0,2,3]]) {
        const a=coords[tri[0]],b=coords[tri[1]],e=coords[tri[2]];
        const p0=xy[tri[0]],p1=xy[tri[1]],p2=xy[tri[2]];
        const ux=b[0]-a[0],uy=b[1]-a[1],vx=e[0]-a[0],vy=e[1]-a[1],den=ux*vy-uy*vx;
        const dx=p1[0]-p0[0],dy=p1[1]-p0[1],ex=p2[0]-p0[0],ey=p2[1]-p0[1];
        const A=(dx*vy-ex*uy)/den,B=(dy*vy-ey*uy)/den,C=(ex*ux-dx*vx)/den,D=(ey*ux-dy*vx)/den;
        c.save();c.beginPath();c.moveTo(...p0);c.lineTo(...p1);c.lineTo(...p2);c.closePath();c.clip();
        c.transform(A/atlas.naturalWidth,B/atlas.naturalWidth,C/atlas.naturalHeight,D/atlas.naturalHeight,
            p0[0]-A*a[0]-C*a[1],p0[1]-B*a[0]-D*a[1]);
        c.drawImage(atlas,0,0);c.restore();
      }
      c.restore();
    }
    function stage(camera,items,active=-1,approach=0) {
      if (!w||!h) return [];
      set(camera);
      const groundY=oy;
      const bg=c.createLinearGradient(0,0,0,h);
      bg.addColorStop(0,'#131411');bg.addColorStop(.33,'#25241f');bg.addColorStop(.57,'#35312a');bg.addColorStop(1,'#1c1d1a');
      c.fillStyle=bg;c.fillRect(0,0,w,h);
      if(atlas?.naturalWidth) {c.globalAlpha=.16;drawCover(c,atlas,0,0,w,h);c.globalAlpha=1;}
      c.fillStyle=pat;c.fillRect(0,0,w,h);
      const gy=clamp(groundY,0,h);
      const floor=c.createLinearGradient(0,gy,0,h);
      floor.addColorStop(0,'#34332b'); floor.addColorStop(.46,'#4a463b');floor.addColorStop(1,'#272a25');
      c.fillStyle=floor;c.fillRect(0,gy,w,h-gy); c.fillStyle=pat;c.fillRect(0,gy,w,h-gy);
      for(let z=-540;z<260;z+=98) {
        for(let x=-660;x<660;x+=220) {
          material([[x,0,z+98],[x+220,0,z+98],[x+220,0,z],[x,0,z]],
            [.36,.78,.26,.19],.48);
        }
      }
      // Fine stone joints anchor the observer to the same uninterrupted floor.
      for(let x=-880;x<=880;x+=110) line([x,0,-1700],[x,0,300],'#13151365',.75);
      for(let z=-600;z<=300;z+=94) line([-1400,0,z],[1400,0,z],'#10120f75',.8);
      // Light escapes from the open leaves in long, foreshortened lanes on the floor.
      // The width and length are in gallery units so the pool changes with camera position.
      for (const b of bays) {
        const edge=project([b.x,0,b.z]);
        if(prep([b.x,0,b.z-100])[2]<8)continue;
        const front=project([b.x,0,b.z-150]), rim=project([b.x+half*1.35,0,b.z-36]);
        const sx=Math.abs(rim[0]-edge[0]), sy=Math.min(h*.48,Math.abs(front[1]-edge[1]));
        if(!sx||!sy)continue;
        c.save();c.beginPath();c.rect(0,edge[1],w,h);c.clip();c.translate(...edge);c.scale(sx,sy);
        const pool=c.createRadialGradient(0,.03,0,0,.13,1);
        pool.addColorStop(0,'#edd8ac52');pool.addColorStop(.47,'#d8bc861d');pool.addColorStop(1,'#dbc08d00');
        c.fillStyle=pool;c.fillRect(-1,-.2,2,1.5);c.restore();
      }
      const boxes=[];
      const order=[0,1,2].sort((a,b)=>bays[b].z-bays[a].z);
      for(const i of order) {
        const b=bays[i],p=items[i];
        const x=b.x,z=b.z,d=z+depth,L=x-half,R=x+half;
        const left=i===0?-1600:x-113, right=i===2?1600:x+113;
        // A glimpse into the next room through a second, set-back casing.
        const rim=[ [L,0,z],[R,0,z],[R,high,z],[L,high,z] ];
        const open=prep([x,130,z])[2]>1;
        if(open) { c.save(); if(path(rim)) c.clip(); }
        face(x-660,-60,x+660,660,d+3,'#3a3b33');
        // When the visitor advances into the room, its photo expands only as far as
        // the resting full viewport crop (the final frame therefore remains sharp).
        if(prep([x,120,d])[2]>1 && p?.img?.naturalWidth) {
          const tl=project([x-122,248,d]),br=project([x+122,-6,d]);
          if(br[0]>tl[0] && br[1]>tl[1]){
            drawCover(c,p.img,tl[0],tl[1],br[0]-tl[0],br[1]-tl[1],p.position);
          }
        }
        
        const lt=[[L,0,z],[L,0,d],[L,high,d],[L,high,z]],rt=[[R,0,z],[R,high,z],[R,high,d],[R,0,d]];
        fill(lt,gradient([L,115,z],[L,115,d],[[0,'#1c1c19'],[.58,b.colour],[1,'#56544a']]),true);
        material([lt[3],lt[2],lt[1],lt[0]],[.266,.27,.111,.36],.68);
        fill(rt,gradient([R,115,z],[R,115,d],[[0,'#514d41'],[.7,b.colour],[1,'#24241d']]),true);
        material([rt[2],rt[1],rt[0],rt[3]],[.612,.26,.098,.37],.72);
        fill([[L,high,z],[L,high,d],[R,high,d],[R,high,z]],'#272823',true);
        fill([[L,0,z],[R,0,z],[R,0,d],[L,0,d]],gradient([x,0,z],[x,0,d],[[0,'#504c40'],[1,'#706c5c']]),true);
        for(const xx of [L+2,R-2]) {
          line([xx,9,d-24],[xx,high-4,d-24],'#d8bb833b',1.2);
          line([xx,high-4,d-24],[x,high-4,d-24],'#d8bb833b',1);
        }
        // A deep wooden pivot leaf turns further in as the camera reaches the sill.
        const hinge=b.hinge, hingeX=x+hinge*(half-2);
        const a=(70+(i===active?24*ease(approach):0))*Math.PI/180;
        const ex=hingeX-hinge*112*Math.cos(a), ez=z+112*Math.sin(a);
        fill([[hingeX,1,z+1],[ex,1,ez],[ex,high-2,ez],[hingeX,high-2,z+1]],
          gradient([hingeX,80,z+1],[ex,80,ez],[[0,'#211e18'],[.12,'#534532'],[.45,'#42382b'],[1,'#27241d']]),true);
        material([[hingeX,high-2,z+1],[ex,high-2,ez],[ex,1,ez],[hingeX,1,z+1]], [.190,.237,.054,.48],.88,'luminosity');
        for(let n=6;n<110;n+=10){
          const t=n/112;line([mix(hingeX,ex,t),3,mix(z+1,ez,t)],[mix(hingeX,ex,t),high-4,mix(z+1,ez,t)],'#18171070',.8);
        }
        line([ex,2,ez],[ex,high-2,ez],'#b9a17b',1.6);
        const hx=mix(hingeX,ex,.83)-hinge*2,hz=mix(z,ez,.83)-2;
        line([hx,80,hz],[hx,116,hz],'#e0c6a0',2);
        if(open) c.restore();
        // Reveals between stepped bays prevent light leaking along a wall junction.
        if(i<2)fill([[right,0,z],[right,ceiling,z],[right,ceiling,bays[i+1].z],[right,0,bays[i+1].z]],'#292a24',true);
        const wall=gradient([x,ceiling,z],[x,0,z],[[0,'#171916'],[.32,'#363731'],[.74,'#403e35'],[1,'#282a24']]);
        const panels=[[left,0,L,ceiling],[R,0,right,ceiling],[L,high,R,ceiling]];
        for (const [x1,y1,x2,y2] of panels) {
          face(x1,y1,x2,y2,z,wall,true);
          if(x2-x1<350) material([[x1,y2,z],[x2,y2,z],[x2,y1,z],[x1,y1,z]],[.018,.04,.139,.83],.52);
          if(y1===0){face(x1,0,x2,4,z-.5,'#171a17');line([x1,4,z-.51],[x2,4,z-.51],'#9791794d',.85);}
        }
        // A carved wooden head and two slender vertical facings give the opening
        // a readable edge even when the room beyond it has almost the same value.
        fill([[L-4,high+4,z-1],[R+4,high+4,z-1],[R+4,high,z-1],[L-4,high,z-1]],'#644d35');
        material([[L-4,high+4,z-1],[R+4,high+4,z-1],[R+4,high,z-1],[L-4,high,z-1]],[.21,.056,.55,.031],.83,'luminosity');
        for(const xx of [L-3.5,R]){
          face(xx,0,xx+3.5,high,z-.8,'#5b4833');
          material([[xx,high,z-.8],[xx+3.5,high,z-.8],[xx+3.5,0,z-.8],[xx,0,z-.8]],[.175,.139,.012,.72],.75,'luminosity');
        }
        if(open) {
          // Each tungsten fitting illuminates both sides of the cut opening.
          c.save();c.beginPath();
          for (const [x1,y1,x2,y2] of panels){
            const q=[[x1,y1,z],[x2,y1,z],[x2,y2,z],[x1,y2,z]].map(project);
            c.moveTo(...q[0]);q.slice(1).forEach(pt=>c.lineTo(...pt));c.closePath();
          }
          c.clip();
          litSpot(x,high+4,z,108,151,[[0,'#e8d2a238'],[.48,'#dcc5991c'],[1,'#e9d4a400']]);
          c.restore();
          line([L,0,z],[L,high,z],'#ddc7a388',1);
          line([L,high,z],[R,high,z],'#e0cda288',1.2);
          line([R,0,z],[R,high,z],'#080a08bb',2);
          line([L,0,z],[R,0,z],'#d7c8aa99',1.1);
          // Low elliptical pools and a flush brass threshold meet the ground plane.
          const base=project([x,-1,z]), ext=project([R+42,-1,z]),front=project([x,0,z-95]);
          if(base[1]<h*1.4 && Number.isFinite(front[1])){
            const sx=Math.abs(ext[0]-base[0]),sy=Math.min(h*.18,Math.abs(front[1]-base[1]));
            if(sx>1 && sy>1){
              c.save(); c.beginPath();c.rect(0,base[1],w,h);c.clip();c.translate(...base);c.scale(sx,sy);
              const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,'#d6c7a130');g.addColorStop(1,'#d9b87900');c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
            }
          }
          // The narrow rail is suspended above eye level, with one warm lamp per door.
          line([x-104,ceiling-23,z-54],[x+104,ceiling-23,z-54],'#121310',3);
          const lamp=project([x,ceiling-27,z-54]);
          if (Number.isFinite(lamp[0])) {
            c.fillStyle='#d8c6a2';c.beginPath();c.ellipse(...lamp,2.8,1.7,0,0,Math.PI*2);c.fill();
          }
          const tl=project([L,high,z]),br=project([R,0,z]);
          boxes[i]={left:tl[0],top:tl[1],width:br[0]-tl[0],height:br[1]-tl[1]};
        }
      }
      // Glancing light on the nearest stone gives the foreground some weight.
      const shade=c.createRadialGradient(w*.50,h*.46,h*.18,w*.50,h*.49,Math.max(w*.68,h*.83));
      shade.addColorStop(0,'#0b0b0900');shade.addColorStop(1,'#090a0868');
      c.fillStyle=shade;c.fillRect(0,0,w,h);
      return boxes;
    }
    return { size, stage, cover(img,pos,amount) {
      if(!img?.naturalWidth || amount<=0) return;
      c.save();c.globalAlpha=clamp(amount);drawCover(c,img,0,0,w,h,pos);c.restore();
    }, get w(){return w;},get h(){return h;} };
  }

  function homeCamera(w,h,sel=0,nudge=[0,0]){
    const narrow=w<=680, focal=narrow?.91:1.05;
    const distance=narrow?Math.max(338,h*focal*200/w):Math.max(330,h*focal*718/w);
    return {x:(narrow?bays[sel].x:0)+nudge[0]*(narrow?2:8),y:137+nudge[1]*2,
      z:(narrow?bays[sel].z:0)-distance, yaw:nudge[0]*.005, focal,axis:narrow?.49:.49};
  }
  const keyList=()=>lobby.items.map(p=>p.key);
  function refresh(){
    if (!lobby || !lobby.host.isConnected) return;
    const s=lobby.surface;
    s.size(); if (!s.w||!s.h) return;
    const narrow=s.w<=680, i=lobby.selected;
    const cam=homeCamera(s.w,s.h,i,lobby.aim);
    if(narrow && Number.isFinite(lobby.x)) cam.x=lobby.x;
    const boxes=s.stage(cam,lobby.items);
    for(let k=0;k<lobby.buttons.length;k++){
      const b=lobby.buttons[k],rect=boxes[k];
      if(!rect){b.hidden=true;continue;}
      b.hidden=false;b.dataset.far=String(narrow&&k!==i);
      b.tabIndex=narrow&&k!==i?-1:0;
      Object.assign(b.style,{left:rect.left+'px',top:rect.top+'px',width:Math.max(1,rect.width)+'px',height:Math.max(1,rect.height)+'px'});
      lobby.selectors[k].setAttribute('aria-pressed',String(k===i));
    }
  }
  function tween(ms,paint) {
    return new Promise(resolve=>{
      const t0=performance.now();
      function step(now) {const t=clamp((now-t0)/ms);paint(t);if(t<1)requestAnimationFrame(step);else resolve();}
      requestAnimationFrame(step);
    });
  }
  function select(i,immediate=false) {
    if(!lobby)return;
    const seq=++lobby.seq;
    const prev=Number.isFinite(lobby.x)?lobby.x:bays[lobby.selected].x;
    lobby.selected=i;
    const quiet=immediate||matchMedia('(prefers-reduced-motion:reduce)').matches||lobby.surface.w>680;
    if(quiet){lobby.x=bays[i].x;refresh();return;}
    tween(380,t=>{if(lobby?.seq===seq){lobby.x=mix(prev,bays[i].x,ease(t));refresh();}});
  }

  function mount(host,{projects,onEnter,plate}) {
    lobby?.cleanup?.();
    const canvas=document.createElement('canvas'), hits=document.createElement('div'), picker=document.createElement('div');
    canvas.className='atrium-drawing';canvas.setAttribute('aria-hidden','true');hits.className='atrium-hits';picker.className='atrium-mobile-nav';
    picker.setAttribute('aria-label','在门厅中选择活动');
    host.replaceChildren(canvas,hits,picker);host.classList.add('venue-atrium');
    const items=projects.map(p=>({...p,img:imageFrom(p.image,refresh)}));
    atlas=plate?imageFrom(plate,refresh):null;
    const buttons=[],selectors=[];
    for (const [i,p] of items.entries()){
      const b=document.createElement('button');b.type='button';b.className='atrium-entry';b.dataset.venue=p.key;b.setAttribute('aria-label','进入'+p.title);
      const wrap=document.createElement('span');wrap.className='atrium-label';
      const meta=document.createElement('span');meta.className='atrium-caption';meta.textContent=p.year+' · '+p.kind;
      const label=document.createElement('span');label.className='atrium-project-name';label.textContent=p.title;
      const mark=document.createElement('i');mark.className='atrium-entry-mark';mark.setAttribute('aria-hidden','true');mark.textContent='↗';
      label.append(mark);wrap.append(meta,label);b.append(wrap);hits.append(b);
      b.onclick=()=>onEnter(p.key); buttons.push(b);
      const choice=document.createElement('button');choice.type='button';choice.textContent=p.title;
      choice.onclick=()=>{if(lobby.selected===i)onEnter(p.key);else select(i);};picker.append(choice);selectors.push(choice);
    }
    const state={host,canvas,surface:canvasSurface(canvas),items,buttons,selectors,selected:0,x:bays[0].x,aim:[0,0],seq:0};
    lobby=state;
    let pending=0;
    function schedule(){ if(!pending)pending=requestAnimationFrame(()=>{pending=0;refresh();});}
    function move(e){
      if(e.pointerType==='touch'||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
      const r=host.getBoundingClientRect();state.aim=[clamp((e.clientX-r.left)/r.width)*2-1,clamp((e.clientY-r.top)/r.height)*2-1];schedule();
    }
    function reset(){state.aim=[0,0];schedule();}
    const ro=new ResizeObserver(schedule);ro.observe(host);host.addEventListener('pointermove',move);host.addEventListener('pointerleave',reset);
    let start=null;const startTouch=e=>{start=e.touches.length===1?e.touches[0].clientX:null;};
    const endTouch=e=>{if(start!==null&&state.surface.w<=680){const dx=e.changedTouches[0].clientX-start;if(Math.abs(dx)>46)select(clamp(state.selected+(dx<0?1:-1),0,2));}start=null;};
    host.addEventListener('touchstart',startTouch,{passive:true});host.addEventListener('touchend',endTouch,{passive:true});
    state.cleanup=()=>{ro.disconnect();cancelAnimationFrame(pending);host.removeEventListener('pointermove',move);host.removeEventListener('pointerleave',reset);host.removeEventListener('touchstart',startTouch);host.removeEventListener('touchend',endTouch);};
    refresh();
  }
  function nearCamera(home,index,t){
    const b=bays[index], steer=phase(0,.62,t), through=phase(.10,1,t);
    return { x:mix(home.x,b.x,steer), y:mix(home.y,130,through)-3*Math.sin(Math.PI*t),
      yaw:home.yaw*(1-steer)+(b.x-home.x)*.00030*Math.sin(Math.PI*steer),
      z:mix(home.z,b.z+depth*.68,through), focal:mix(home.focal,.94,through),axis:mix(home.axis,.5,through) };
  }
  function targetImage(){
    return document.querySelector('#stage .scene-layer:last-child img, #stage .spatial-photo:last-child img');
  }

  /* The reference still is a one-point photograph. These rings describe measured
     corners, from outer casing to rear opening. Each ring advances with its own
     inverse depth as the camera crosses it; the corridors between them stretch in
     perspective instead of zooming the entire plate. */
  const rings = [
    [-1,-1,2,2,.98], [.169,.054,.831,.978,1], [.188,.090,.808,.94,1.044],
    [.264,.196,.727,.732,1.33], [.384,.315,.594,.689,1.99],
    [.397,.346,.581,.683,2.04]
  ];
  function atlasPass(canvas,t,subject,pos) {
    const c=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight;
    if(!atlas?.naturalWidth) {drawCover(c,subject,0,0,w,h,pos);return;}
    const aw=atlas.naturalWidth, ah=atlas.naturalHeight;
    const s=Math.max(w/aw,h/ah), ww=aw*s,hh=ah*s;
    const cx=w*.5,cy=h*.50;
    const proj=(u,v,d)=>{
      const scale=d/Math.max(.015,d-t);
      return [cx+(u-.49)*ww*scale,cy+(v-.5)*hh*scale];
    };
    const uvCorners=r=>[[r[0],r[1]],[r[2],r[1]],[r[2],r[3]],[r[0],r[3]]];
    const screen=r=>uvCorners(r).map(q=>proj(q[0],q[1],r[4]));
    const back=screen(rings.at(-1)),im=subject?.naturalWidth?subject:atlas;
    drawCover(c,im,0,0,w,h,pos);
    if(t<1.98){
      c.save();c.beginPath();back.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.clip();
      const l=back[0][0],top=back[0][1],bw=back[2][0]-l,bh=back[2][1]-top;
      // Limit the far scene to its resting full-frame magnification.
      const iw=Math.min(bw,w*1.4),ih=Math.min(bh,h*1.4);drawCover(c,im,Math.max(w-iw,Math.min(l,0))*(bw>=w)+l*(bw<w),Math.max(h-ih,Math.min(top,0))*(bh>=h)+top*(bh<h),iw,ih,pos);c.restore();
    }
    // Affine triangles are subdivided along depth to keep grain and wood courses
    // attached to the reveals even at the oblique edges of a phone screen.
    function triangle(uv,xy){
      const [u,v,m,n,a,b]=uv.flat(), [x,y,g,j,k,l]=xy.flat();
      const du=m-u,dv=n-v,eu=a-u,ev=b-v,det=du*ev-dv*eu;
      if(Math.abs(det)<.000001)return;
      const A=((g-x)*ev-(k-x)*dv)/det,B=((j-y)*ev-(l-y)*dv)/det;
      const C=((k-x)*du-(g-x)*eu)/det,D=((l-y)*du-(j-y)*eu)/det;
      c.save();c.beginPath();
      const mx=(x+g+k)/3,my=(y+j+l)/3;
      for(const [i,pt] of xy.entries()){
        const dx=pt[0]-mx,dy=pt[1]-my,len=Math.hypot(dx,dy)||1;
        const xx=pt[0]+dx/len*.70, yy=pt[1]+dy/len*.70;
        if(i)c.lineTo(xx,yy);else c.moveTo(xx,yy);
      }
      c.closePath();c.clip();c.transform(A/aw,B/aw,C/ah,D/ah,x-A*u-C*v,y-B*u-D*v);c.drawImage(atlas,0,0);c.restore();
    }
    for(let i=rings.length-2;i>=0;i--){
      const ro=rings[i],ri=rings[i+1];
      if(t>=ri[4]-.015) continue;
      const o=uvCorners(ro),inc=uvCorners(ri);
      const slices=i===0?1:5;
      for(let k=0;k<slices;k++){
        const a=k/slices,b=(k+1)/slices, da=mix(ro[4],ri[4],a),db=mix(ro[4],ri[4],b);
        if(t>=db-.015)continue;
        const interpol=(j,f)=>[mix(o[j][0],inc[j][0],f),mix(o[j][1],inc[j][1],f)];
        for(let j=0;j<4;j++){
          const j2=(j+1)%4,us=[interpol(j,a),interpol(j2,a),interpol(j2,b),interpol(j,b)];
          const qs=us.map((uv,idx)=>proj(...uv,idx<2?da:db));
          triangle([us[0],us[1],us[2]],[qs[0],qs[1],qs[2]]);
          triangle([us[0],us[2],us[3]],[qs[0],qs[2],qs[3]]);
        }
      }
    }
    if(t>1.52) {c.save();c.globalAlpha=phase(1.52,1.94,t);drawCover(c,im,0,0,w,h,pos);c.restore();}
  }

  function film(url) {
    const v=document.createElement('video'); v.playsInline=true;v.muted=true;v.preload='auto';v.src=url;
    return v;
  }
  async function playFilm(video,canvas,previous,destination,pos) {
    const overlay=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight;
    let timeout;
    try {
      await Promise.race([
        video.play(),
        new Promise((_,fail)=>{timeout=setTimeout(()=>fail(new Error('film unavailable')),1800);})
      ]);
      clearTimeout(timeout);
      const start=performance.now();
      return await new Promise(resolve=>{
        function frame(){
          if(video.error||performance.now()-start>14000){resolve(false);return;}
          const d=video.duration, now=video.currentTime;
          if(video.readyState>=2 && video.videoWidth){
            const fade=clamp(now/.16);
            overlay.save();overlay.globalAlpha=fade;
            const s=Math.max(w/video.videoWidth,h/video.videoHeight);
            overlay.drawImage(video,(w-video.videoWidth*s)/2,(h-video.videoHeight*s)/2,video.videoWidth*s,video.videoHeight*s);overlay.restore();
            if(Number.isFinite(d)&&d-now<.54){
              overlay.save();overlay.globalAlpha=phase(0,.50,.54-(d-now));drawCover(overlay,destination,0,0,w,h,pos);overlay.restore();
            }
          }
          if(video.ended||(Number.isFinite(d)&&now>=d-.035))resolve(true);
          else requestAnimationFrame(frame);
        } frame();
      });
    } catch{return false;}finally{clearTimeout(timeout);video.pause();video.removeAttribute('src');video.load();}
  }
  async function travel({fromKey=null,toKey=null,reverse=false,reduce=false,onCross,clip=null,targetPhoto=null}) {
    if(!lobby || reduce || !fromKey&&!toKey){await onCross?.();return;}
    const keys=keyList(), ai=keys.indexOf(fromKey),bi=keys.indexOf(toKey), index=bi<0?ai:bi;
    if(index<0){await onCross?.();return;}
    const overlay=document.createElement('canvas');overlay.className='venue-passage-cover';
    overlay.setAttribute('aria-hidden','true');document.body.append(overlay);
    const surface=canvasSurface(overlay);surface.size();
    const {w,h}=surface,c=overlay.getContext('2d');
    const departing=targetImage();const src=departing?.naturalWidth?departing:lobby.items[ai>=0?ai:index].img;
    const srcPos=departing?.naturalWidth?getComputedStyle(departing).objectPosition:lobby.items[ai>=0?ai:index].position;
    const dest=targetPhoto?.naturalWidth?targetPhoto:lobby.items[index].img;
    const dstPos=targetPhoto?.naturalWidth?targetPhoto.style.objectPosition:lobby.items[index].position;
    const v=clip && ai>=0&&bi>=0 ? film(clip) : null;
    let crossed=false;
    const cross=async()=>{if(crossed)return;crossed=true;await onCross?.();};
    try {
      if(ai<0 || bi<0){
        if(w<=680 && lobby.selected!==index)select(index,true);
        const home=homeCamera(w,h,index,lobby.aim);
        const coming=ai<0, items=lobby.items.map(x=>({...x}));
        if(!coming){items[index].img=src;items[index].position=srcPos;}
        else if(targetPhoto){items[index].img=dest;items[index].position=dstPos;}
        const draw=t=>{
          surface.stage(nearCamera(home,index,t),items,index,phase(.08,.84,t));
          surface.cover(coming?dest:src,coming?dstPos:srcPos,phase(.58,.94,t));
        };
        draw(coming?0:1);
        if(!coming)await cross();
        await tween(coming?1160:850, q=>draw(coming?q:1-q));
        if(coming)await cross();
      } else {
        // Turn from the last exhibit into an adjoining passage; its near casing
        // occludes the outgoing image continuously. Only then does the dolly begin.
        surface.cover(src,srcPos,1);
        const dir=reverse?-1:1;
        await tween(480,t=>{
          const q=ease(t);const shift=dir*w*q;
          c.save();c.translate(-shift*.38,0);drawCover(c,src,0,0,w,h,srcPos);c.restore();
          c.save();const edge=dir>0?w*(1-q):w*q;
          c.beginPath();c.rect(dir>0?edge:0,0,dir>0?w-edge:edge,h);c.clip();
          c.translate(dir*w*.14*(1-q),0);
          if(atlas?.naturalWidth && v)drawCover(c,atlas,0,0,w,h);
          else atlasPass(overlay,0,dest,dstPos);
          c.restore();
          if(q>.001 && q<.999){
            const band=Math.min(50,w*.055)*Math.sin(Math.PI*q);
            const lip=c.createLinearGradient(edge-band,0,edge+band,0);
            lip.addColorStop(0,'#17140e00');lip.addColorStop(.44,'#524330');lip.addColorStop(.66,'#211e16');lip.addColorStop(1,'#211d1600');
            c.fillStyle=lip;c.fillRect(edge-band,0,band*2,h);
          }
        });
        await cross();
        let ok=false;
        const next=targetImage(); const subject=next?.naturalWidth?next:dest;
        const pos=next?.naturalWidth?getComputedStyle(next).objectPosition:dstPos;
        if(v)ok=await playFilm(v,overlay,src,subject,pos);
        if(!ok)await tween(1140,t=>atlasPass(overlay,1.96*ease(t),subject,pos));
        surface.cover(subject,pos,1);
      }
      if(!crossed)await cross();
      if(overlay.animate)await overlay.animate([{opacity:1},{opacity:0}],{duration:160,fill:'forwards'}).finished.catch(()=>{});
    } finally {overlay.remove();}
  }
  window.venuePassage={mount,travel,focus(key){
    if(!lobby)return;
    const i=keyList().indexOf(key);if(i>=0){select(i,true);lobby.buttons[i].focus({preventScroll:true});}
  }};
})();
