(() => {
  'use strict';

  // Center pixels of the 10 × 4 circles in the original sRGB swatch sheet.
  const colors = Object.freeze((
    'e8d3c0 d89c7a d6c38b cfc3a9 849b91 e1ccb1 d4baad c2cedc b0b1b6 e4e6e1 ' +
    '979771 91ad9e 686789 b77f70 e5e2b9 beb1a8 a79a89 8a95a9 9fabb9 9aa690 ' +
    '91a0a5 99857e 7d7465 88878d b4746b e6d6d9 676662 ab545a 724e52 f3eeea ' +
    'bca295 aea9a6 ceb797 9a7549 bca289 d3d2d0 ecced0 b57c82 f4d1d7 feecd8'
  ).split(' ').map(hex => '#' + hex));

  const placement = `
    uniform vec2 grid;
    uniform vec2 viewport;
    uniform float columns;
    uniform float progress;
    uniform float pixelScale;
    float age(float index) {
      float x = (mod(index, columns) + .5) / columns;
      float y = (floor(index / columns) + .5) / (40. / columns);
      float delay = .008 + .19*x + .065*(1. - y) + .037*fract(index*.618);
      return clamp((progress-delay)/(.690+.035*fract(index*.413)), 0., 1.);
    }
    vec2 place(float index, vec2 offset) {
      vec2 cell = grid / vec2(columns,40./columns);
      vec2 center = vec2(mod(index,columns)+.5, floor(index/columns)+.5)*cell;
      vec2 p = center + (viewport-grid)*.5 + offset*cell.x*.42;
      return (p/viewport*2.-1.)*vec2(1.,-1.);
    }
  `;
  const precision = 'precision mediump float;\n';
  const surfaceVertex = `
    attribute vec3 cellCorner;
    varying vec2 local;
    varying vec2 seed;
    varying float t;
    varying float swatch;
    varying float radius;
    ${placement}
    void main() {
      float i = cellCorner.x;
      local = cellCorner.yz*1.02;
      seed = fract(vec2(.137,.373)*i);
      t = age(i);
      swatch = (i+.5)/64.;
      radius = grid.x / columns * .42 * pixelScale;
      gl_Position = vec4(place(i,local),0.,1.);
    }
  `;
  const surfaceFragment = precision + `
    uniform sampler2D noise;
    uniform sampler2D palette;
    varying vec2 local;
    varying vec2 seed;
    varying float t;
    varying float swatch;
    varying float radius;
    void main() {
      float r = length(local);
      float edge = 1.-smoothstep(1.-.65/radius,1.+.65/radius,r);
      if (edge<.001 || t>.81) discard;
      vec2 uv = local + vec2(.19,.31);
      float patch = texture2D(noise,uv*.035+seed).r;
      float broken = texture2D(noise,uv*.127+seed).r;
      float grit = texture2D(noise,uv*.51+seed).r;
      float release = .016 + .19*(1.-r) + .28*patch + .22*broken + .14*grit;
      float coverage = 1.-smoothstep(release-.048,release+.025,t);
      gl_FragColor = vec4(texture2D(palette, vec2(swatch,.5)).rgb,edge*coverage);
    }
  `;
  const speckVertex = `
    attribute vec2 origin;
    attribute vec2 drift;
    attribute vec2 bend;
    attribute vec4 speck;
    varying float opacity;
    varying float shape;
    varying float swatch;
    ${placement}
    void main() {
      float i = speck.x;
      float t = age(i);
      float birth = speck.y;
      float size = speck.z;
      shape = speck.w;
      swatch = (i+.5)/64.;
      float flight = clamp((t-birth)/max(.22,1.-birth),0.,1.);
      float reveal = smoothstep(birth-.067,birth+.007,t);
      float fade = 1.-smoothstep(.61+.17*shape,.965+.035*shape,t);
      opacity = reveal*fade*(.52+.46*shape);
      float spread = flight*(.48+.83*flight);
      vec2 q = origin + drift*spread + bend*flight*(1.-flight)*3.;
      gl_Position = vec4(place(i,q),0.,1.);
      float radius = grid.x/columns*.42;
      float diameter = clamp(radius*.034,.86,1.85) * size;
      gl_PointSize = max(1.,diameter*pixelScale*(1.-.27*flight));
      if(opacity<.005) gl_Position.xy = vec2(-3.);
    }
  `;
  const speckFragment = precision + `
    uniform sampler2D palette;
    varying float opacity;
    varying float shape;
    varying float swatch;
    void main() {
      vec2 p = gl_PointCoord*2.-1.;
      p.x += (shape-.5)*p.y*.88;
      p.y *= .84+.42*shape;
      float silhouette = .64*(abs(p.x)+abs(p.y))+.36*length(p);
      float coverage = 1.-smoothstep(.48,1.07,silhouette);
      gl_FragColor = vec4(texture2D(palette,vec2(swatch,.5)).rgb,coverage*opacity);
    }
  `;

  function seededRandom(seed) {
    return () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
  }

  let field;
  function material() {
    if (field) return field;
    const random = seededRandom(192046);
    const noise = Uint8Array.from({length:128*128}, () => Math.floor(random()*256));
    const noiseAt = (u,v) => {
      const x = u*128-.5, y = v*128-.5;
      const ix = Math.floor(x), iy = Math.floor(y), fx = x-ix, fy = y-iy;
      const a = noise[(iy&127)*128+(ix&127)];
      const b = noise[(iy&127)*128+((ix+1)&127)];
      const c = noise[((iy+1)&127)*128+(ix&127)];
      const d = noise[((iy+1)&127)*128+((ix+1)&127)];
      return ((a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy)/255;
    };
    // Same three material scales as the surface shader: grains detach from
    // their own part of the disk when the underlying deposit breaks apart.
    const side = 34;
    const particles = new Float32Array(40*side*side*10);
    const faces = [];
    let count=0;
    for (let i=0;i<40;i++) {
      faces.push(i,-1,-1,i,1,-1,i,-1,1,i,-1,1,i,1,-1,i,1,1);
      const dx = i*.137%1, dy = i*.373%1;
      const wind = .35+.4*Math.sin(i*2.1);
      for (let iy=0;iy<side;iy++) for (let ix=0;ix<side;ix++) {
        const x=(ix+random())/side*2-1, y=(iy+random())/side*2-1;
        const r=Math.hypot(x,y);
        if(r>1) continue;
        const u=x+.19,v=y+.31;
        const patch=noiseAt(u*.035+dx,v*.035+dy);
        const broken=noiseAt(u*.127+dx,v*.127+dy);
        const grit=noiseAt(u*.51+dx,v*.51+dy);
        const release=.016+.19*(1-r)+.28*patch+.22*broken+.14*grit;
        const speed=.35+1.55*random();
        const shape=random();
        const size=.63+1.75*Math.pow(random(),1.45);
        const gust=(patch-.5)*2.1;
        const vx=(x*.86+wind+gust+(random()-.5)*1.2)*speed;
        const vy=(y*.78-.29+(broken-.5)*1.03+(random()-.5)*1.15)*speed;
        const values=[x,y,vx,vy,(broken-.5)*.78,(patch-.5)*.86,i,release,size,shape];
        particles.set(values,count*10);count++;
      }
    }
    field={noise,particles:particles.subarray(0,count*10),faces:new Float32Array(faces),count};
    return field;
  }

  const contextOptions = {
    alpha:true, antialias:false, depth:false, stencil:false, premultipliedAlpha:true,
    preserveDrawingBuffer:false, powerPreference:'low-power', failIfMajorPerformanceCaveat:true
  };

  async function createRenderer(canvas) {
    const gl=canvas.getContext('webgl',contextOptions);
    if (!gl) return null;
    const textures=[],buffers=[],programs=[];
    let disposed=false;
    function dispose() {
      if (disposed) return;
      disposed=true;
      buffers.forEach(buffer=>gl.deleteBuffer(buffer));
      textures.forEach(texture=>gl.deleteTexture(texture));
      programs.forEach(program=>gl.deleteProgram(program));
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    function program(vertex,fragment,attributes) {
      const result=gl.createProgram();
      programs.push(result);
      const shaders=[vertex,fragment].map((source,index)=>{
        const shader=gl.createShader(index?gl.FRAGMENT_SHADER:gl.VERTEX_SHADER);
        gl.shaderSource(shader,source);
        gl.compileShader(shader);
        gl.attachShader(result,shader);
        return shader;
      });
      attributes.forEach(([name],i)=>gl.bindAttribLocation(result,i,name));
      gl.linkProgram(result);
      shaders.forEach(shader=>gl.deleteShader(shader));
      return {result,attributes};
    }
    function bindUniforms(pass) {
      if(!gl.getProgramParameter(pass.result,gl.LINK_STATUS)) throw new Error('Pigment shader unavailable');
      gl.useProgram(pass.result);
      gl.uniform1i(gl.getUniformLocation(pass.result,'palette'),0);
      gl.uniform1i(gl.getUniformLocation(pass.result,'noise'),1);
      pass.uniforms=Object.fromEntries(['grid','viewport','columns','pixelScale','progress']
        .map(name=>[name,gl.getUniformLocation(pass.result,name)]));
    }
    function texture(index,w,h,data,format,filter,wrap) {
      const t=gl.createTexture();textures.push(t);
      gl.activeTexture(gl.TEXTURE0+index);gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap);
      gl.texImage2D(gl.TEXTURE_2D,0,format,w,h,0,format,gl.UNSIGNED_BYTE,data);
    }
    function upload(renderPass,data) {
      const buffer=gl.createBuffer();buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      renderPass.buffer=buffer;
      renderPass.stride=renderPass.attributes.reduce((sum,a)=>sum+a[1]*4,0);
    }

    let surface,dust,data;
    try {
      surface=program(surfaceVertex,surfaceFragment,[['cellCorner',3]]);
      dust=program(speckVertex,speckFragment,[['origin',2],['drift',2],['bend',2],['speck',4]]);
      // Waiting on LINK_STATUS can stall a cold Metal shader compiler.
      // Poll completion before querying locations or using either program.
      const parallel=gl.getExtension('KHR_parallel_shader_compile');
      if (!parallel) { dispose(); return null; }
      let attempts=0;
      while (programs.some(p=>!gl.getProgramParameter(p,parallel.COMPLETION_STATUS_KHR))) {
        if (gl.isContextLost() || ++attempts>240) { dispose(); return null; }
        await new Promise(resolve=>setTimeout(resolve,16));
      }
      bindUniforms(surface);bindUniforms(dust);
      data=material();upload(surface,data.faces);upload(dust,data.particles);
      const rgb=new Uint8Array(64*4);
      colors.forEach((hex,i)=>{const c=parseInt(hex.slice(1),16);rgb.set([c>>16,c>>8&255,c&255,255],4*i);});
      texture(0,64,1,rgb,gl.RGBA,gl.NEAREST,gl.CLAMP_TO_EDGE);
      texture(1,128,128,data.noise,gl.LUMINANCE,gl.LINEAR,gl.REPEAT);
    } catch {
      dispose();return null;
    }
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0,0,0,0);
    let width=0,height=0,columns=0,previous=-1;
    function layout(w,h,c) {
      if(disposed||w<=0||h<=0||c<=0) return;
      const cw=w*1.12,ch=h*1.24;
      const ratio=Math.min(window.devicePixelRatio||1,1.6,1800/cw,Math.sqrt(1.4e6/(cw*ch)));
      const pw=Math.max(1,Math.round(cw*ratio)),ph=Math.max(1,Math.round(ch*ratio));
      if(w===width&&h===height&&c===columns&&pw===canvas.width&&ph===canvas.height) return;
      width=w;height=h;columns=c;previous=-1;
      if(canvas.width!==pw)canvas.width=pw;
      if(canvas.height!==ph)canvas.height=ph;
      gl.viewport(0,0,pw,ph);
      for(const pass of [surface,dust]) {
        gl.useProgram(pass.result);
        const u=pass.uniforms;
        gl.uniform2f(u.grid,w,h);gl.uniform2f(u.viewport,cw,ch);
        gl.uniform1f(u.columns,c);gl.uniform1f(u.pixelScale,pw/cw);
      }
    }
    function passDraw(pass,mode,count,p) {
      gl.useProgram(pass.result);gl.bindBuffer(gl.ARRAY_BUFFER,pass.buffer);
      let offset=0;
      pass.attributes.forEach(([,size],slot)=>{
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot,size,gl.FLOAT,false,pass.stride,offset);
        offset+=size*4;
      });
      gl.uniform1f(pass.uniforms.progress,p);
      gl.drawArrays(mode,0,count);
      for(let slot=1;slot<pass.attributes.length;slot++) gl.disableVertexAttribArray(slot);
    }
    canvas.addEventListener('webglcontextlost',()=>{disposed=true;},{once:true});
    function draw(p) {
      if(disposed||!width||!Number.isFinite(p)) return false;
      const live=p>0&&p<1;
      if(p===previous) return live;
      previous=p;
      gl.clear(gl.COLOR_BUFFER_BIT);
      if(!live) return false;
      passDraw(surface,gl.TRIANGLES,data.faces.length/3,p);
      passDraw(dust,gl.POINTS,data.count,p);
      return true;
    }
    return {layout,draw,dispose};
  }
  // A fresh browser may spend hundreds of milliseconds starting the GPU
  // process. Wake it away from the wheel/touch thread, and build the static
  // particle buffer there as well. No frame crosses this worker boundary.
  if (typeof document === 'undefined') {
    self.onmessage = () => {
      try {
        const probe = new OffscreenCanvas(1,1).getContext('webgl',contextOptions);
        if (!probe) { self.postMessage(null); return; }
        const samples = material();
        self.postMessage(samples,[samples.noise.buffer,samples.faces.buffer,samples.particles.buffer]);
      } catch { self.postMessage(null); }
    };
    return;
  }
  const scriptURL = document.currentScript?.src;
  let warming;
  function warmDevice() {
    if (warming) return warming;
    warming = new Promise(resolve => {
      let worker;
      try { worker = new Worker(scriptURL); } catch { resolve(false); return; }
      const timer = setTimeout(() => finish(null),5000);
      function finish(samples) {
        clearTimeout(timer);
        worker.terminate();
        if (samples) field = samples;
        resolve(Boolean(samples));
      }
      worker.onmessage = event => finish(event.data);
      worker.onerror = () => finish(null);
      worker.postMessage('warm');
    });
    return warming;
  }

  function createMorandiPigment(canvas) {
    if (!scriptURL || location.protocol==='file:' || !window.Worker || !window.OffscreenCanvas) return null;
    let live, disposed=false, width=0, height=0, columns=0;
    const ready = warmDevice().then(async available => {
      if (!available || disposed) return false;
      try { live = await createRenderer(canvas); } catch { return false; }
      if (disposed) { live?.dispose(); live=null; return false; }
      live?.layout(width,height,columns);
      return Boolean(live);
    });
    return {
      ready,
      layout(w,h,c) {
        width=w; height=h; columns=c;
        live?.layout(w,h,c);
      },
      draw(progress) { return live?.draw(progress) || false; },
      dispose() { disposed=true; live?.dispose(); live=null; }
    };
  }
  createMorandiPigment.colors=colors;
  window.createMorandiPigment=createMorandiPigment;
})();
