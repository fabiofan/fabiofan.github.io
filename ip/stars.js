window.PeepholeStars = (() => {
  'use strict';
  const positions = [[618,89],[1290,85],[636,976],[1288,976]];
  const radius = 26, size = 2 * radius + 1, poses = 24;
  // Slightly different bevel orientations catch different angles of the same moving light.
  const normals = [-2.30,-.67,2.38,.67];
  const strengths = [.78,.65,.90,.71];
  const clamp = t => Math.max(0,Math.min(1,t));
  function canvas(w,h) {
    const c=document.createElement('canvas'); c.width=w; c.height=h; return c;
  }
  function starSprite(image,index) {
    const [x,y]=positions[index], left=x-radius, top=y-radius;
    const tile=canvas(size,size), g=tile.getContext('2d',{willReadFrequently:true});
    const sx=(image.naturalWidth||image.width)/1920, sy=(image.naturalHeight||image.height)/1080;
    g.drawImage(image,left*sx,top*sy,size*sx,size*sy,0,0,size,size);
    const rgba=g.getImageData(0,0,size,size).data;
    // Isolate the connected original gold (the nearby circle may also enter the crop).
    const keep=new Uint8Array(size*size), queue=[radius*(size+1)];
    keep[queue[0]]=1;
    for(let k=0;k<queue.length;k++){
      const i=queue[k], px=i%size, py=Math.floor(i/size);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=px+dx, ny=py+dy, j=ny*size+nx;
        if(nx<0||ny<0||nx>=size||ny>=size||keep[j]||rgba[4*j+3]<10)continue;
        keep[j]=1;queue.push(j);
      }
    }
    // Bake a travelling, bevel-shaped highlight. Dim and bright versions share the
    // gold artwork beneath them; outside that exact silhouette pixels stay transparent.
    const atlas=canvas(size*poses,size*2), out=atlas.getContext('2d');
    const luminance=new Float32Array(size*size);
    for(const i of queue)luminance[i]=(.27*rgba[4*i]+.58*rgba[4*i+1]+.15*rgba[4*i+2])*rgba[4*i+3]/65025;
    const bend=(index===0||index===3)?1:-1;
    for(let lane=0;lane<2;lane++){
      const sign=lane?-bend:bend;
      for(let n=0;n<poses;n++){
        const u=n/(poses-1);
        // A small glancing tip, a broader curved facet, then the adjacent shoulder.
        const cx=sign*(-1.8-10.6*u+14.5*u*u);
        const cy=-20.5+26*u;
        const angle=Math.atan2(26,sign*(-10.6+29*u));
        const sn=Math.sin(angle), cs=Math.cos(angle);
        const frame=out.createImageData(size,size);
        for(const i of queue){
          const px=i%size, py=Math.floor(i/size);
          const dx=px-radius-cx, dy=py-radius-cy;
          const along=dx*cs+dy*sn, across=-dx*sn+dy*cs;
          const core=Math.exp(-.5*((along/5.1)**2+(across/1.9)**2));
          const wash=Math.exp(-.5*((along/7.6)**2+(across/4.4)**2));
          const ex=(luminance[i+1]||0)-(luminance[i-1]||0);
          const ey=(luminance[i+size]||0)-(luminance[i-size]||0);
          const bevel=clamp((ex*sign+ey)*1.8+.46);
          const a=rgba[4*i+3]*Math.min(1,core*(.52+.45*bevel)+wash*.17);
          if(a<1)continue;
          const off=i*4;
          frame.data[off]=255;
          frame.data[off+1]=Math.round(225+24*bevel);
          frame.data[off+2]=Math.round(166+61*bevel);
          frame.data[off+3]=Math.round(a);
        }
        out.putImageData(frame,n*size,lane*size);
      }
    }
    return {tile,atlas,x:left,y:top};
  }
  function prepare(far,near) {
    const art=far||near;
    if(!art||!(art.naturalWidth||art.width))throw Error('Decode the peephole illustration before preparing its gold highlights.');
    return positions.map((_,i)=>starSprite(art,i));
  }
  function fromAtlas(image) {
    const w=size*poses, h=size*2;
    return positions.map(([x,y],i)=>{
      const atlas=canvas(w,h);
      atlas.getContext('2d').drawImage(image,0,i*h,w,h,0,0,w,h);
      return {tile:{width:size,height:size},atlas,x:x-radius,y:y-radius};
    });
  }
  function noise(seed) {
    let n=(seed+1)>>>0;
    n=Math.imul(n^(n>>>16),0x21f0aaad);
    n=Math.imul(n^(n>>>15),0x735a2d97);
    return ((n^(n>>>15))>>>0)/4294967296;
  }
  function pack(phase,gain,lane) {
    if(phase<=0||phase>=1||gain<=0)return 0;
    const attack=Math.min(1,phase/.19), tail=Math.exp(-3.1*Math.max(0,phase-.25));
    const fade=clamp((1-phase)/.20);
    const amount=Math.round(31*clamp(gain*attack*tail*fade));
    return amount ? (1+Math.round(phase*(poses-1))+poses*(amount+32*lane))/1536 : 0;
  }
  function levels({clock=0,opening=1,position=0,reduced=false,small=false}={}) {
    if(reduced)return [0,0,0,0];
    const mobile=small?1:.96;
    return positions.map(([x,y],i)=>{
      // Drawn by stage.js at angle -.22 about y=533; this is the same beam at the corner.
      const beamCross=(x-(y-533)*Math.tan(.22)-368)/1170;
      const phase=(opening-beamCross+.040)/.110;
      const sweep=pack(phase,strengths[i]*mobile*(1-clamp(position/.14)),i===1||i===2?1:0);
      if(sweep)return sweep;
      if(opening<.995||(position>.001&&position<.999))return 0;
      // Sparse environmental reflections. Jitter, skipped intervals and angle select a facet.
      // There is no per-star oscillator and no obligation for all four to light up in sequence.
      const epoch=Math.floor(clock/3.5);
      if(!epoch||noise(epoch*5)>.64)return 0;
      const start=epoch*3.5+.28+noise(epoch*5+1)*2.18;
      const incidence=noise(epoch*5+2)*2*Math.PI-Math.PI;
      const alignment=Math.cos(incidence-normals[i]);
      if(alignment<.68||normals.some(n=>Math.cos(incidence-n)>alignment))return 0;
      const environmentalPhase=(clock-start-(1-alignment)*.23)/(.46+noise(epoch*5+3)*.38);
      const gain=(.25+.36*noise(epoch*5+4))*alignment**4*(position<.01?1:.68);
      return pack(environmentalPhase,gain*mobile,Math.sin(incidence-normals[i])<0?0:1);
    });
  }
  function draw(ctx,resources,state,amounts=levels(state)) {
    if(!resources)return;
    ctx.save(); const alpha=ctx.globalAlpha;
    ctx.globalCompositeOperation='screen';
    resources.forEach((s,i)=>{
      if(!amounts[i])return;
      const bits=Math.round(amounts[i]*1536)-1;
      const phase=bits%poses, light=Math.floor(bits/poses), lane=Math.floor(light/32);
      ctx.globalAlpha=alpha*((light%32)/31);
      ctx.drawImage(s.atlas,phase*size,lane*size,size,size,s.x,s.y,size,size);
    });
    ctx.restore();
  }
  return {prepare,fromAtlas,levels,draw};
})();
