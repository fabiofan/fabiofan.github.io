/* The feature coordinates are in the supplied 1920 × 1080 peephole illustration. */
window.PeepholeFace = (() => {
  const W = 1920, H = 1080;
  const clamp = x => Math.max(0, Math.min(1, Number(x) || 0));
  const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  function canvas(w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  const features = [
    { x: 864, y: 510, w: 150, h: 193, cx: 938, cy: 604, tilt: -.36, half: 48, thick: 4.2, clear: 11 },
    { x: 1148, y: 485, w: 81, h: 115, cx: 1186, cy: 541, tilt: -.32, half: 22, thick: 2.7, clear: 7 },
    { x: 832, y: 458, w: 83, h: 65, cx: 867, cy: 484, clear: 2, brow: true },
    { x: 1173, y: 632, w: 66, h: 79, cx: 1199, cy: 691, clear: 3 }
  ];
  const rays = Array.from({length: 20}, (_, i) => [Math.cos(i * Math.PI / 10), Math.sin(i * Math.PI / 10)]);

  function separateFeature(source, spec) {
    const {x,y,w,h,cx,cy,clear} = spec, area = w * h;
    const patch = source.getImageData(x,y,w,h).data;
    const dist = new Float32Array(area).fill(1e5);
    const inside = new Uint8Array(area), queue = [(cy-y)*w+cx-x];
    // Only the connected chocolate-coloured feature belongs to this matte.
    for (let index=0; index<queue.length; index++) {
      const k=queue[index]; if (inside[k]) continue;
      inside[k]=1;
      const j=k*4;
      if (patch[j]>178 || patch[j+1]>122 || patch[j+2]>108) continue;
      if (spec.brow) {
        const bx=x+k%w, by=y+Math.floor(k/w);
        const axisY=478+.013*(bx-892)*(bx-892);
        if (bx<842 || bx>903 || by<axisY-5.8 || by>axisY+7.6 || patch[j]>136) continue;
      }
      dist[k]=0;
      if (k%w) queue.push(k-1);
      if (k%w<w-1) queue.push(k+1);
      if (k>=w) queue.push(k-w);
      if (k<area-w) queue.push(k+w);
    }
    const diag=Math.SQRT2;
    for (let v=1; v<h-1; v++) for (let u=1; u<w-1; u++) {
      const i=v*w+u;
      dist[i]=Math.min(dist[i],dist[i-1]+1,dist[i-w]+1,dist[i-w-1]+diag,dist[i-w+1]+diag);
    }
    for (let v=h-2; v>0; v--) for (let u=w-2; u>0; u--) {
      const i=v*w+u;
      dist[i]=Math.min(dist[i],dist[i+1]+1,dist[i+w]+1,dist[i+w+1]+diag,dist[i+w-1]+diag);
    }
    const layer=canvas(w,h),skin=canvas(w,h);
    const lc=layer.getContext('2d'), sc=skin.getContext('2d');
    const paint=lc.createImageData(w,h), background=sc.createImageData(w,h);
    // Fill the skin from clear pixels around this same eye. Near edges the nearest
    // samples dominate, retaining the local cheek/forehead lighting gradient.
    for (let v=0;v<h;v++) for (let u=0;u<w;u++) {
      const k=v*w+u, j=k*4;
      let fade=1-smooth((dist[k]-clear)/3);
      if (spec.brow) { const bx=x+u;fade*=smooth((y+v-(466+.68*(bx-894)))/3); }
      if (!fade) continue;
      let red=0,green=0,blue=0,total=0;
      for (const [dx,dy] of rays) {
        for (let r=1;r<Math.max(w,h);r+=2) {
          const a=Math.max(0,Math.min(w-1,Math.round(u+dx*r)));
          const b=Math.max(0,Math.min(h-1,Math.round(v+dy*r)));
          const p=b*w+a;
          if (dist[p]<=clear+3) continue;
          const weight=1/(r*r+.5), q=p*4;
          red+=weight*patch[q];green+=weight*patch[q+1];blue+=weight*patch[q+2];total+=weight;break;
        }
      }
      // This low-amplitude dither keeps a filled eyelid from making a flat band.
      const seed=((x+u)*73856093)^((y+v)*19349663), grain=((seed>>>7)%13-6)*.25;
      background.data[j]=total?red/total+grain:patch[j];
      background.data[j+1]=total?green/total+grain:patch[j+1];
      background.data[j+2]=total?blue/total+grain:patch[j+2];
      background.data[j+3]=Math.round(fade*255);
      paint.data[j]=patch[j];paint.data[j+1]=patch[j+1];paint.data[j+2]=patch[j+2];paint.data[j+3]=spec.brow?Math.round(255*fade*(1-smooth((dist[k]-.7)/1.5))):background.data[j+3];
    }
    lc.putImageData(paint,0,0);sc.putImageData(background,0,0);
    return {...spec,layer,skin};
  }

  function prepare(image) {
    const original=canvas(W,H), c=original.getContext('2d',{willReadFrequently:true});
    c.drawImage(image,0,0,W,H);
    const [left,right,brow,mouth]=features.map(f=>separateFeature(c,f));
    const inset={x:519,y:100,w:868,h:866};
    const mask=canvas(inset.w,inset.h), m=mask.getContext('2d');
    m.translate(952-inset.x,531-inset.y);m.scale(423,421);
    const falloff=m.createRadialGradient(0,0,.89,0,0,1);
    falloff.addColorStop(0,'#fff');falloff.addColorStop(1,'rgba(255,255,255,0)');
    m.fillStyle=falloff;m.fillRect(-1,-1,2,2);
    return {original,eyes:[left,right],brow,mouth,inset,mask,inner:canvas(inset.w,inset.h)};
  }

  function drawEye(c,f,amount,curiosity) {
    if (!amount && !curiosity) return;
    c.drawImage(f.skin,f.x,f.y);
    const lineBlend=smooth((amount-.80)/.18), layerBlend=1-smooth((amount-.91)/.085), sy=Math.max(.016,Math.pow(1-amount,1.10));
    const side=f.half>30?1:.73;
    c.save();c.translate(f.cx-8.1*side*curiosity,f.cy-5.4*side*curiosity);c.rotate(f.tilt);
    c.scale(1+.101*curiosity,1+.145*curiosity);
    // Compress vertically in the eye's own tilted coordinate system, so its
    // original sculpted texture and asymmetric oval survive the whole approach.
    if (layerBlend>0) {
      c.save();c.globalAlpha*=layerBlend;c.translate(0,7*amount);
      c.scale(1-.045*amount,sy);c.rotate(-f.tilt);c.drawImage(f.layer,f.x-f.cx,f.y-f.cy);c.restore();
    }
    if (lineBlend>0) {
      c.globalAlpha*=lineBlend;c.translate(0,7*amount);
      const w=f.half, h=f.thick;
      // A tapered crease, with both tips returning to the same surface.
      c.beginPath();c.moveTo(-w,1);
      c.bezierCurveTo(-w*.72,-h*.8,-w*.16,-h*2.9,w*.65,-h*.6);
      c.quadraticCurveTo(w*.94,-h*.03,w,1.1);
      c.bezierCurveTo(w*.57,-h*.4,w*.02,-h*.38,-w*.65,h*.8);
      c.quadraticCurveTo(-w*.94,h*1.22,-w,1);c.closePath();
      c.shadowColor='rgba(107,50,29,.23)';c.shadowBlur=1.8;c.shadowOffsetY=1;
      c.fillStyle='#6d351e';c.fill();
    }
    c.restore();
  }

  function expression(c,r,blink,curiosity) {
    for (const f of r.eyes) drawEye(c,f,blink,curiosity);
    if (curiosity) {
      const b=r.brow;c.drawImage(b.skin,b.x,b.y);
      c.save();c.translate(b.cx-2.4*curiosity,b.cy-8.5*curiosity);
      c.rotate(-.068*curiosity);c.drawImage(b.layer,b.x-b.cx,b.y-b.cy);c.restore();
      const m=r.mouth, mx=1206,my=672;
      c.drawImage(m.skin,m.x,m.y);
      c.save();c.translate(mx-3.2*curiosity,my-1.3*curiosity);c.rotate(.11*curiosity);
      c.scale(1+.30*curiosity,1-.16*curiosity);c.drawImage(m.layer,m.x-mx,m.y-my);c.restore();
    }
  }

  function draw(ctx,r,state={}) {
    const blink=clamp(state.blink), curiosity=clamp(state.curiosity);
    ctx.drawImage(r.original,0,0);
    if (!curiosity) { expression(ctx,r,blink,0);return; }
    const inner=r.inner, c=inner.getContext('2d'), box=r.inset;
    c.clearRect(0,0,box.w,box.h);
    c.save();c.translate(-box.x,-box.y);
    const px=970, py=673;
    c.translate(px+2.5*curiosity,py-1.7*curiosity);c.rotate(-.032*curiosity);c.translate(-px,-py);
    c.drawImage(r.original,box.x-18,box.y-18,box.w+36,box.h+36,box.x-18,box.y-18,box.w+36,box.h+36);
    expression(c,r,blink,curiosity);c.restore();
    // The matte is stationary in lens space. Ring, corner stars and room stay put.
    c.save();c.globalCompositeOperation='destination-in';c.drawImage(r.mask,0,0);c.restore();
    ctx.drawImage(inner,box.x,box.y);
  }
  return {prepare,draw};
})();
