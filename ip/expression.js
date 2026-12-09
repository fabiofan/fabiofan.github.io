/* Facial details are sampled from the masked head before its late perspective mesh. */
window.PeepholeExpression = (() => {
  const clamp = x => Math.max(0, Math.min(1, x));
  function ease(a,b,v) { const t=clamp((v-a)/(b-a)); return t*t*(3-2*t); }
  function wave(t,a,b,c,d) { return ease(a,b,t)*(1-ease(c,d,t)); }
  function make(w,h) { const c=document.createElement('canvas');c.width=w;c.height=h;return c; }
  // Head-piece local coordinates. Inner ellipses contain the entire original mark.
  // The outer ellipses feather its deformation into the surrounding cheek or brow.
  const marks=[
    {x:192.5,y:257,rx:31,ry:40,core:.65}, {x:290.5,y:240.5,rx:26,ry:37,core:.65},
    {x:164.5,y:221.8,rx:31,ry:21,core:.7}, {x:291.5,y:200,rx:23,ry:17,core:.7},
    {x:286.7,y:288,rx:24,ry:20,core:.64}
  ];
  const box={x:130,y:178,w:192,h:135};
  function prepare(head) {
    const original=head.image, target=make(original.width,original.height);
    const ctx=target.getContext('2d');ctx.drawImage(original,0,0);
    const source=ctx.getImageData(box.x,box.y,box.w,box.h), output=ctx.createImageData(box.w,box.h);
    const fields=marks.map(m=>{
      const ids=[],weights=[];
      for(let y=0;y<box.h;y++)for(let x=0;x<box.w;x++){
        const u=(box.x+x-m.x)/m.rx, v=(box.y+y-m.y)/m.ry;
        const r=Math.sqrt(u*u+v*v);if(r>=1)continue;
        ids.push(y*box.w+x);weights.push(1-ease(m.core,1,r));
      }
      return {ids:Int32Array.from(ids),weights:Float32Array.from(weights)};
    });
    const len=box.w*box.h;
    return { original,target,ctx,source,output,fields,deltaX:new Float32Array(len),deltaY:new Float32Array(len),key:'' };
  }
  function update(head,r,{progress=0,notice=0,phase}={}) {
    if (!r) return;
    const p=clamp(progress), lead=clamp(Math.max(notice,wave(p,0,.065,.14,.30)));
    const effort=wave(p,.1,.31,.62,.79), look=wave(p,.43,.61,.72,.82);
    const foot=Number.isFinite(phase)?Math.sin(phase):Math.sin(p*Math.PI*5.7);
    // Native eyes, mouth and hairline are restored before the landing mesh takes over.
    const settle=1-ease(.755,.82,p), energy=(lead+effort+look)*settle;
    if (energy<.001) {head.image=r.original;r.key='';return;}
    const key=[lead,effort,look,foot,settle].map(n=>Math.round(n*256)).join('/');
    if(r.key===key){head.image=r.target;return;}r.key=key;
    // Positive x moves the gaze towards the approaching lens. Eyelids and brows
    // prepare for a step first; the mouth releases again before the head settles.
    const alert=lead*settle, force=effort*settle, focus=look*settle;
    const lids=force*(.17+.17*Math.max(0,foot));
    const gaze=2*alert+4.4*focus, lift=-2.9*alert-2.2*focus;
    const poses=[
      [gaze,lift,1+.18*alert+.07*force,1+.30*alert-lids+.14*focus,-.033*force],
      [gaze*.83,lift*.93,1+.17*alert+.07*force,1+.31*alert-lids+.15*focus,-.023*force],
      [-.9*alert+1.6*focus,-7.3*alert+2.6*force-4.8*focus,1+.055*alert,1+.10*alert,.12*force-.07*alert],
      [.8*alert+1.4*focus,-6.6*alert+2.4*force-3.8*focus,1+.06*alert,1+.12*alert,-.135*force+.075*alert],
      [-1.2*alert+1.2*focus,2.3*alert-1.6*force-.6*focus,.77+.23*(1-alert)+.28*force+.12*focus,1+.56*alert-.24*force+.16*focus,-.12*force+.06*focus]
    ];
    const dx=r.deltaX,dy=r.deltaY;dx.fill(0);dy.fill(0);
    for(let k=0;k<marks.length;k++){
      const m=marks[k], [tx,ty,sx,sy,angle]=poses[k], a=Math.cos(angle)*sx,b=-Math.sin(angle)*sy,c=Math.sin(angle)*sx,d=Math.cos(angle)*sy;
      const {ids,weights}=r.fields[k];
      for(let j=0;j<ids.length;j++){
        const i=ids[j],w=weights[j], x=i%box.w+box.x-m.x,y=(i/box.w|0)+box.y-m.y;
        dx[i]+=w*(a*x+b*y+tx-x);dy[i]+=w*(c*x+d*y+ty-y);
      }
    }
    const src=r.source.data, dest=r.output.data;
    for(let i=0;i<dx.length;i++){
      const destX=i%box.w,destY=i/box.w|0;
      let x=destX,y=destY;
      // Solve the forward texture warp backwards at the actual source point.
      // Evaluating the falloff at the destination can sample an eyebrow twice on a squint.
      for(let step=0;step<5;step++){
        x=Math.max(0,Math.min(box.w-1.001,x));y=Math.max(0,Math.min(box.h-1.001,y));
        const px=x|0,py=y|0,tx=x-px,ty=y-py,k=py*box.w+px,l=k+box.w;
        const wa=(1-tx)*(1-ty),wb=tx*(1-ty),wc=(1-tx)*ty,wd=tx*ty;
        const ox=wa*dx[k]+wb*dx[k+1]+wc*dx[l]+wd*dx[l+1];
        const oy=wa*dy[k]+wb*dy[k+1]+wc*dy[l]+wd*dy[l+1];
        x+=.81*(destX-ox-x);y+=.81*(destY-oy-y);
      }
      x=Math.max(0,Math.min(box.w-1.001,x));y=Math.max(0,Math.min(box.h-1.001,y));
      const ix=x|0,iy=y|0,fx=x-ix,fy=y-iy,j=(iy*box.w+ix)*4,j2=j+box.w*4;
      const tl=(1-fx)*(1-fy),tr=fx*(1-fy),bl=(1-fx)*fy,br=fx*fy;
      for(let k=0;k<4;k++)dest[i*4+k]=tl*src[j+k]+tr*src[j+4+k]+bl*src[j2+k]+br*src[j2+4+k];
    }
    // Keep the soft painted smile legible at the small scale of the runner.
    const mouth=r.fields[4],gain=.23*alert+.16*force+.11*focus;
    for(let j=0;j<mouth.ids.length;j++){
      const index=4*mouth.ids[j],dark=clamp((204-dest[index])/30);
      const depth=1-gain*dark*mouth.weights[j];
      for(let c=0;c<3;c++)dest[index+c]*=depth;
    }
    r.ctx.putImageData(r.output,box.x,box.y);head.image=r.target;
  }
  return {prepare,update};
})();
