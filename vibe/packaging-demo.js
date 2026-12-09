// The interactive cutaway uses the 150 × 101 × 48 mm clearance in the exported
// dielines. The two source views remain available beside their vector plans.
const packagingShapes = {
  drawer: {name: '抽屉盒', count: 10, view: '部件爆炸', net: '左边是内托，右边是外套。'},
  book: {name: '书型翻盖盒', count: 8, view: '开盖状态', net: '左边是内盒，右边是封壳。'}
};
const packagingPapers = {
  kraft: {name: '牛皮纸', finish: '哑光', color: [202, 161, 108]},
  white: {name: '白卡纸', finish: '哑光', color: [232, 227, 213]},
  gloss: {name: '涂布纸', finish: '亮光', color: [219, 224, 231]}
};
const packagingAssetRoot = new URL('./草稿素材/折序/', document.currentScript.src);
const packagingImage = name => new URL(name + '.webp', packagingAssetRoot).href;

// Orthographic projection. Each board has thickness, so the cut edges and
// inside walls remain visible while opening the tray or rotating the cover.
const azimuth = 33 * Math.PI / 180;
const elevation = 28 * Math.PI / 180;
const eye = [Math.sin(azimuth) * Math.cos(elevation), -Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation)];
const boxFaces = [[0,3,2,1], [4,5,6,7], [0,1,5,4], [1,2,6,5], [2,3,7,6], [3,0,4,7]];
function board(faces, x0, x1, y0, y1, z0, z1, turn) {
  if (x0 >= x1 || y0 >= y1 || z0 >= z1) return;
  let points = [[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],
                [x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
  if (turn) points = points.map(turn);
  for (const indices of boxFaces) {
    const vertices = indices.map(i => points[i]);
    const [a,b,c] = vertices;
    const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2];
    const vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
    const normal = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx];
    const length = Math.hypot(...normal);
    for (let i=0;i<3;i++) normal[i] /= length;
    if (normal[0]*eye[0]+normal[1]*eye[1]+normal[2]*eye[2] < 0.001) continue;
    const distance=vertices.reduce((sum,p)=>sum+p[0]*eye[0]+p[1]*eye[1]+p[2]*eye[2],0)/4;
    faces.push({vertices, normal, distance});
  }
}

function tray(faces, front, back, from, to) {
  const left = -75, right = 75, thickness = 1.7;
  const part = (x0,x1,y0,y1,z0,z1) =>
    board(faces, x0,x1,Math.max(from,y0),Math.min(to,y1),z0,z1);
  part(left,right,front,back,2,2+thickness);
  part(left,left+thickness,front,back,2+thickness,50);
  part(right-thickness,right,front,back,2+thickness,50);
  part(left+thickness,right-thickness,back-thickness,back,2+thickness,50);
  part(left+thickness,right-thickness,front,front+thickness,2+thickness,50);
}

// One small seamless texture per matte stock. Keep the grain fixed while
// dragging; regenerating noise on each frame would make the paper shimmer.
const grains = new Map();
function paperGrain(paper) {
  if (grains.has(paper)) return grains.get(paper);
  const tile = document.createElement('canvas');
  tile.width = tile.height = 96;
  const pen = tile.getContext('2d');
  let seed = 1321;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const noise = pen.createImageData(tile.width, tile.height);
  for (let offset = 0; offset < noise.data.length; offset += 4) {
    const value = random() < .55 ? 255 : 20;
    noise.data[offset] = noise.data[offset + 1] = noise.data[offset + 2] = value;
    noise.data[offset + 3] = Math.floor(random() * (paper === 'kraft' ? 15 : 7));
  }
  pen.putImageData(noise, 0, 0);
  if (paper === 'kraft') {
    pen.strokeStyle = '#47352717';
    pen.lineWidth = .55;
    for (let i = 0; i < 125; i++) {
      const x = random()*96, y = random()*96;
      pen.beginPath();
      pen.moveTo(x,y);
      pen.lineTo(x+random()*2.5, y+random()-.5);
      pen.stroke();
    }
  }
  grains.set(paper, tile);
  return tile;
}

function paperModel(canvas, shape, paper, amount) {
  const {width, height} = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width*ratio), pixelHeight = Math.round(height*ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,width,height);
  const isBook = shape === 'book';
  const trayFaces = [], shell = [], movable = [], sleeveBase = [];
  let groups;
  if (isBook) {
    board(trayFaces,-79,79,-54,54,0,2);
    tray(trayFaces,-50.5,50.5,-50.5,50.5);
    board(trayFaces,-79,79,51.5,54,2,51);
    const angle=amount*112*Math.PI/180;
    board(movable,-79,79,-53,53,51,53,([x,y,z])=>[
      x,53+(y-53)*Math.cos(angle)+(z-51)*Math.sin(angle),
      51-(y-53)*Math.sin(angle)+(z-51)*Math.cos(angle)
    ]);
    // Draw the visible top in front while it covers the tray; at greater
    // angles the visible underside sits behind the front walls.
    groups = angle < Math.atan2(eye[2], -eye[1])
      ? [trayFaces, movable] : [movable, trayFaces];
  } else {
    const edge=-53, front=-50.5-94*amount, back=front+101;
    tray(trayFaces,front,back,edge,back);
    board(sleeveBase,-79,79,edge,53,0,1.8);
    board(shell,-79,-77.2,edge,53,1.8,52);
    board(shell,77.2,79,edge,53,1.8,52);
    board(shell,-79,79,edge,53,52,53.8);
    tray(movable,front,back,front,edge);
    groups = [sleeveBase, trayFaces, shell, movable];
  }
  const cosA=Math.cos(azimuth), sinA=Math.sin(azimuth);
  const cosE=Math.cos(elevation), sinE=Math.sin(elevation);
  const screen = ([x,y,z])=>[x*cosA+y*sinA, (x*sinA-y*cosA)*sinE-z*cosE];
  const points = groups.flat().flatMap(face=>face.vertices.map(screen));
  const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
  const left=Math.min(...xs), top=Math.min(...ys);
  const modelWidth=Math.max(...xs)-left, modelHeight=Math.max(...ys)-top;
  const scale=Math.min(width*.84/modelWidth,height*.79/modelHeight,height/(isBook ? 153 : 145));
  const originX=width*.5-scale*(left+modelWidth/2);
  const originY=height*.48-scale*(top+modelHeight/2);
  const project = point=>{
    const [x,y]=screen(point);
    return [originX+x*scale,originY+y*scale];
  };
  const shadow = (y,radius,strength) => {
    const [px,py]=project([0,y,0]);
    ctx.save();
    ctx.translate(px+scale*4,py+scale*7);
    ctx.scale(scale*radius,scale*radius*.33);
    const light=ctx.createRadialGradient(0,0,0,0,0,1);
    light.addColorStop(0,'rgba(15,13,9,'+strength+')');
    light.addColorStop(1,'rgba(15,13,9,0)');
    ctx.fillStyle=light;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  };
  shadow(0,108,.40);
  if (!isBook) shadow(-78*amount,88,.22);
  const material=packagingPapers[paper];
  const grain=paper==='gloss' ? null : ctx.createPattern(paperGrain(paper),'repeat');
  const tone = value => 'rgb('+material.color.map(c=>Math.max(0,Math.min(255,Math.round(c*value)))).join(',')+')';
  const paint = faces => {
    faces.sort((a,b)=>a.distance-b.distance);
    for (const {vertices,normal} of faces) {
      const [p,q,r,s]=vertices.map(project);
      const light=.80+.11*normal[1]-.17*normal[0]+.23*normal[2];
      const grad=ctx.createLinearGradient(p[0],p[1],r[0]+.01,r[1]+.01);
      // The tray floor sits beneath an opening; its soft inner shade keeps
      // the depth legible even with the pale uncoated paper.
      const floor = normal[2] > .96 && vertices.every(v=>v[2] > 3 && v[2] < 4);
      grad.addColorStop(0,tone(floor ? light-.23 : light+.065));
      if (paper==='gloss') {
        grad.addColorStop(.57,tone(light-.01));
        grad.addColorStop(.67,tone(light+.20));
        grad.addColorStop(.78,tone(light+.04));
      }
      grad.addColorStop(1,tone(floor ? light-.1 : light-.075));
      ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);ctx.lineTo(...r);ctx.lineTo(...s);ctx.closePath();
      ctx.fillStyle=grad;ctx.fill();
      if (grain) {ctx.fillStyle=grain;ctx.fill();}
      ctx.lineWidth=.48;ctx.strokeStyle=tone(light-.10);ctx.stroke();
    }
  };
  for (const faces of groups) {
    paint(faces);
    if (!isBook && faces === shell && amount > 0) {
      // A soft shade at the sleeve opening describes the part of the tray
      // still under its roof. The exposed tray lies in front of this plane.
      const corners = [[-77.2,-53,52],[77.2,-53,52],[77.2,-53,1.8],[-77.2,-53,1.8]].map(project);
      const [a,b,c,d] = corners;
      const wash = ctx.createLinearGradient((a[0]+b[0])/2,(a[1]+b[1])/2,(c[0]+d[0])/2,(c[1]+d[1])/2);
      const intensity = Math.min(1,amount/.15);
      wash.addColorStop(0,'rgba(26,22,17,'+.62*intensity+')');
      wash.addColorStop(.48,'rgba(26,22,17,'+.4*intensity+')');
      wash.addColorStop(1,'rgba(26,22,17,'+.20*intensity+')');
      ctx.beginPath();
      ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineTo(...c);ctx.lineTo(...d);ctx.closePath();
      ctx.fillStyle=wash;ctx.fill();
    }
  }
}

class PackagingDemo extends HTMLElement {
  constructor() {
    super();
    this.shape='drawer';
    this.paper='kraft';
    this.mode='model';
    this.opening=.74;
    const root=this.attachShadow({mode:'open'});
    root.innerHTML=`
      <style>
        :host{display:block;container-type:inline-size;min-width:0;color-scheme:dark}
        *{box-sizing:border-box}[hidden]{display:none!important}
        .studio{overflow:hidden;background:#201f1d;color:#f5efe5;border:1px solid #625649;border-radius:8px}
        .toolbar,.choices,.materials{display:flex;align-items:center}
        .toolbar{justify-content:space-between;flex-wrap:wrap;gap:5px 12px;padding:9px 12px;border-bottom:1px solid #544a3f}
        button{font:inherit;cursor:pointer;touch-action:manipulation}
        button:focus-visible,a:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid #ffd69e;outline-offset:-2px}
        .choices{gap:2px}.choices button,.materials button{min-height:44px;border:1px solid transparent;border-radius:4px;color:#d0c7bb;background:none;padding:6px 10px;font-size:15px}
        .choices button:hover,.materials button:hover{background:#38332e}
        .forms button[aria-pressed="true"]{background:#f0dfc4;color:#2c251d}
        .modes button[aria-pressed="true"]{border-bottom-color:#e4c5a4;border-radius:0;color:#fff3da}
        .plates{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);gap:1px;background:#514a41}
        figure{display:flex;flex-direction:column;min-width:0;margin:0;background:#272624}
        .surface{position:relative;overflow:hidden;height:min(clamp(230px,35cqw,408px),var(--paper-stage-limit,408px));display:grid}
        .model{background:radial-gradient(ellipse at 42% 35%,#a6a19a,#76736e 70%,#686762)}
        .net{background:#f9fafc}
        .sample{background:#26221d}
        canvas,img{width:100%;height:100%;display:block;min-height:0}
        img{object-fit:contain}.sample img{object-fit:cover}
        canvas{cursor:ew-resize;touch-action:pan-y}
        .credit{display:flex;gap:7px;align-items:center;justify-content:space-between;padding:9px 12px;min-height:34px;line-height:1.4;color:#cdc4b6;font-size:14px}
        .credit a{color:#ffe3bf;text-decoration-thickness:1px;text-underline-offset:3px}
        .controls{display:flex;justify-content:space-between;align-items:center;gap:10px 24px;padding:8px 12px;background:#201f1d;border-top:1px solid #514a41}
        .opening{flex:1;display:flex;align-items:center;gap:9px;font-size:15px;min-width:110px;max-width:360px}
        input{min-width:38px;width:100%;height:34px;accent-color:#edce9e;cursor:ew-resize;margin:0}
        output{font:12px/1.1 ui-monospace,monospace;color:#e2d2bd;min-width:4ch;text-align:right}
        .opening span{white-space:nowrap}
        .materials{gap:3px}.materials button{display:flex;align-items:center;gap:6px;padding:4px 8px;white-space:nowrap}
        .materials button[aria-pressed="true"]{border-color:#bb9971;color:#fff0d8}
        .swatch{width:17px;height:17px;border-radius:50%;background-size:220%;background-position:57% 40%;box-shadow:inset 0 0 0 1px #ffffff33;flex:none}
        @container(max-width:620px){
          .controls{flex-wrap:wrap;gap:0 15px}.opening{max-width:none}.materials{margin-left:auto}
          .toolbar{padding:6px 8px}.choices button{padding-inline:7px}
        }
        @container(max-width:480px){
          .toolbar{display:grid;grid-template-columns:1fr;gap:1px;justify-items:start}
          .choices button{min-height:42px}
          .plates{grid-template-columns:minmax(0,1fr)}
          .surface{height:clamp(195px,58cqw,260px)}
          .secondary{display:grid;align-items:stretch;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr)}
          .secondary .surface{height:90px}
          .secondary .credit{align-self:center;flex-direction:column;align-items:start;line-height:1.5}
          .secondary .sample img{object-position:center 48%}
          .controls{display:grid;grid-template-columns:minmax(0,1fr);gap:2px}
          .materials{width:100%;justify-content:space-between}
          .materials button{font-size:14px;padding-inline:5px}.credit{padding:6px 9px}
        }
        @container(max-width:270px){
          .controls{padding-inline:7px}.materials button{gap:3px;padding-inline:3px}.swatch{width:14px;height:14px}
        }
        @media(prefers-contrast:more){.credit{color:white}}
      </style>
      <section class="studio" aria-label="折序结构与材质演示">
        <div class="toolbar">
          <div class="choices forms" role="group" aria-label="选择盒型">${Object.entries(packagingShapes).map(([id,s])=>`<button type="button" data-shape="${id}">${s.name}</button>`).join('')}</div>
          <div class="choices modes" role="group" aria-label="选择对照视图">
            <button type="button" data-mode="model">三维与材质</button><button type="button" data-mode="net">刀线与成型</button>
          </div>
        </div>
        <div class="plates">
          <figure>
            <div class="surface model" id="left-plate">
              <canvas role="img" aria-label="抽屉盒开合结构示意"></canvas>
              <img id="left-image" alt="" hidden>
            </div>
            <figcaption class="credit"><span id="left-source" data-live-lettering></span><a id="net-link" target="_blank" rel="noopener" hidden>查看矢量刀线 ↗</a></figcaption>
          </figure>
          <figure class="secondary">
            <div class="surface sample" id="right-plate"><img id="right-image" alt=""></div>
            <figcaption class="credit"><span id="right-source" data-live-lettering></span></figcaption>
          </figure>
        </div>
        <div class="controls">
          <label class="opening" for="open-amount"><span>开合</span><input type="range" min="0" max="100" value="74" id="open-amount"><output for="open-amount">74%</output></label>
          <div class="materials" role="group" aria-label="选择纸材和表面处理">${Object.entries(packagingPapers).map(([id,p])=>`<button type="button" data-paper="${id}" aria-label="${p.name}，${p.finish}"><i aria-hidden="true" class="swatch" style="background-image:url('${packagingImage('paper-'+id)}')"></i>${p.name}</button>`).join('')}</div>
        </div>
      </section>`;
    const canvas=root.querySelector('canvas');
    const range=root.querySelector('#open-amount');
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if (!button) return;
      if (button.dataset.shape) this.shape=button.dataset.shape;
      if (button.dataset.paper) this.paper=button.dataset.paper;
      if (button.dataset.mode) this.mode=button.dataset.mode;
      this.renderSelection();
    });
    range.addEventListener('input',()=>this.setOpening(range.valueAsNumber));
    let drag=null;
    canvas.addEventListener('pointerdown',event=>{
      if (!event.isPrimary || event.button !== 0) return;
      drag={id:event.pointerId,x:event.clientX,opening:this.opening};
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove',event=>{
      if (drag?.id!==event.pointerId) return;
      this.setOpening(Math.round((drag.opening+(event.clientX-drag.x)/Math.max(100,canvas.clientWidth*.72))*100));
    });
    const finish=()=>{drag=null;};
    canvas.addEventListener('lostpointercapture',finish);
    canvas.addEventListener('pointercancel',finish);
    this.resizer=new ResizeObserver(()=>this.drawModel());
    this.renderSelection();
  }

  connectedCallback() {this.resizer.observe(this.shadowRoot.querySelector('canvas'));}
  disconnectedCallback() {this.resizer.disconnect();}

  setOpening(value) {
    const root=this.shadowRoot,percent=Math.max(0,Math.min(100,value));
    this.opening=percent/100;
    root.querySelector('#open-amount').value=String(percent);
    root.querySelector('output').textContent=percent+'%';
    this.drawModel();
  }

  drawModel() {
    if (this.mode==='model') paperModel(this.shadowRoot.querySelector('canvas'),this.shape,this.paper,this.opening);
  }

  renderSelection() {
    const root=this.shadowRoot,shape=packagingShapes[this.shape],paper=packagingPapers[this.paper];
    const net=this.mode==='net';
    root.querySelectorAll('button').forEach(button=>{
      const active=button.dataset.shape===this.shape || button.dataset.mode===this.mode || button.dataset.paper===this.paper;
      button.setAttribute('aria-pressed', String(active));
    });
    root.querySelector('.controls').hidden=net;
    const canvas=root.querySelector('canvas');
    canvas.hidden=net;
    canvas.setAttribute('aria-label',shape.name+'，'+paper.name+'，开合结构示意');
    root.getElementById('left-plate').classList.toggle('net',net);
    const left=root.getElementById('left-image');
    left.hidden=!net;
    if (net) {left.src=packagingImage(this.shape+'-net');left.alt=shape.name+'展开刀线。'+shape.net;}
    const netLink=root.getElementById('net-link');
    netLink.hidden=!net;
    netLink.href=new URL(this.shape+'-dieline.svg',packagingAssetRoot).href;
    netLink.setAttribute('aria-label','在新标签页查看'+shape.name+'刀线');
    root.getElementById('left-source').textContent=net?'原站实录 · '+shape.count+' 面':'结构示意';
    const right=root.getElementById('right-image');
    root.getElementById('right-plate').className='surface '+(net?'model':'sample');
    right.src=packagingImage(net?this.shape+'-kraft':'paper-'+this.paper);
    right.alt=net?shape.name+'，牛皮纸原站'+shape.view:paper.name+'，'+paper.finish+'表面在同一束光下的材质示意';
    root.getElementById('right-source').textContent=net?'原站实录 · '+shape.view:'材质示意 · 同一束光';
    this.drawModel();
  }
}
customElements.define('packaging-demo', PackagingDemo);
