/* The three lines share one material pass and one light with the peephole. */
window.PortfolioGlass = (() => {
  'use strict';

  const runs = [
    {source:[8,8,1900,294], width:1643/1734, height:260/976, y:478/976, portraitWidth:.96, portraitY:0, bevel:9},
    {source:[8,320,690,94], width:446/1734, height:63/976, y:77.5/976, portraitWidth:.44, portraitY:-.46, bevel:10},
    {source:[720,320,565,94], width:364/1734, height:62/976, y:876/976, portraitWidth:.35, portraitY:.46, bevel:10}
  ];
  const light = {x:-.24,y:-.23,scroll:0};
  const listeners = new Set();
  const clamp = x => Math.max(-1,Math.min(1,x));

  // All consumers receive the same eased coordinates, in viewport space.
  function subscribeLight(listener) {
    listeners.add(listener);
    listener(light);
    return () => listeners.delete(listener);
  }

  const vertexSource = `
    attribute vec2 position;
    attribute vec2 reliefUv;
    attribute vec2 letterUv;
    attribute float bevel;
    varying vec2 vScreen, vRelief, vLetter;
    varying float vBevel;
    void main() {
      vScreen = position - .5;
      vRelief = reliefUv;
      vLetter = letterUv - .5;
      vBevel = bevel;
      gl_Position = vec4(position.x*2.-1.,1.-position.y*2.,0.,1.);
    }`;
  const fragmentSource = `
    precision highp float;
    uniform sampler2D relief, studio, environment;
    uniform vec3 light;
    uniform float useEnvironment;
    varying vec2 vScreen, vRelief, vLetter;
    varying float vBevel;

    float bump(float x) { return exp(-x*x); }

    void main() {
      vec4 material = texture2D(relief,vRelief);
      if (material.a <= .008) discard;
      vec2 normal = material.rg * 2. - 1.;
      float depth = 35. * material.b;
      float slope = .98*pow(max(0.,1.-depth/vBevel),.67);
      float nz = sqrt(1.-slope*slope);
      vec2 facing = 2.*normal*slope*nz;
      float rim = bump((depth-.85)/1.05);
      float edge = bump((depth-vBevel*.53)/(vBevel*.19));
      vec2 uv;
      uv.x = .52+.315*facing.x+.32*vLetter.x+.035*sin(vLetter.y*5.+vLetter.x*6.);
      uv.y = .43+.40*facing.y+.24*vLetter.y+.063*sin(vLetter.x*10.+vLetter.y*2.)+.09*vScreen.y;
      uv += vec2(.24*light.x+.032*light.z,.26*light.y+.21*light.z);
      uv = vec2(fract(uv.x),1.-abs(mod(uv.y,2.)-1.));
      vec3 fill = texture2D(studio,uv).rgb;
      vec3 reflection = mix(fill, min(vec3(1.),.59*fill+.62*texture2D(environment,uv).rgb),useEnvironment);
      vec2 lamp = vec2(.77*light.x-.32,.74*light.y+.62*light.z-.47);
      vec2 delta = vScreen-.5*light.xy-vec2(0.,.25*light.z);
      float local = 1./(1.+dot(vec2(18.,9.)*delta,delta));
      float glint = 62.*rim+26.*slope;
      float base = 29.+24.*nz+46.*rim+14.*(.5+.5*vLetter.y)-17.*edge;
      float ambient = (base+glint*max(0.,dot(normal,lamp))+(14.+.30*glint)*local)/255.;
      vec3 color = min(vec3(1.),ambient+(.83+.34*slope+.40*rim-.18*edge)*reflection);
      float alpha = material.a*(.87+.13*max(slope,rim));
      gl_FragColor = vec4(color*alpha,alpha);
    }`;

  function load(file) {
    const image = new Image();
    image.src = '/ip/'+file;
    return image.decode().then(() => image);
  }

  function prepareMaterial(gl, images) {
    const program = gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program,0,'position');
    gl.bindAttribLocation(program,1,'reliefUv');
    gl.bindAttribLocation(program,2,'letterUv');
    gl.bindAttribLocation(program,3,'bevel');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      throw Error('Glass material shader is unavailable.');
    }
    gl.useProgram(program);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    [2,2,2,1].forEach((count,index) => {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index,count,gl.FLOAT,false,7*4,index*2*4);
    });
    const textures = [images.relief,images.studio,images.environment || images.studio].map((image,index) => {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0+index);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.uniform1i(gl.getUniformLocation(program,['relief','studio','environment'][index]),index);
      return texture;
    });
    gl.uniform1f(gl.getUniformLocation(program,'useEnvironment'),images.environment ? 1 : 0);
    const lightPosition = gl.getUniformLocation(program,'light');
    const corners = [[0,0],[1,0],[0,1],[0,1],[1,0],[1,1]];

    function resize(width,height,ratio) {
      const vertices = [];
      const portrait = width < height;
      for (const run of runs) {
        const [sx,sy,sw,sh] = run.source;
        const w = portrait ? run.portraitWidth : run.width;
        const h = portrait ? w*width*sh/sw/height : run.height;
        const cy = portrait ? .5+run.portraitY*width/height : run.y;
        for (const [x,y] of corners) {
          vertices.push(.5+(x-.5)*w,cy+(y-.5)*h,
            (sx+x*sw)/images.relief.width,(sy+y*sh)/images.relief.height,
            x,y,run.bevel);
        }
      }
      gl.canvas.width = Math.max(1,Math.round(width*ratio));
      gl.canvas.height = Math.max(1,Math.round(height*ratio));
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
    }
    function draw() {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(lightPosition,light.x,light.y,light.scroll);
      gl.drawArrays(gl.TRIANGLES,0,runs.length*6);
    }
    function destroy() {
      for (const texture of textures) gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    }
    return {resize,draw,destroy};
  }

  function mount(host) {
    if (!host) return () => {};
    const quiet = matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = document.createElement('canvas');
    canvas.className = 'glass-letter-surface';
    canvas.setAttribute('aria-hidden','true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    host.appendChild(canvas);
    const fallback = [...host.querySelectorAll('.glass-fallback span')];
    let gl = null, material = null, images = null;
    let box, frame = 0, last = 0, visible = true, disposed = false;
    let targetX = light.x, targetY = light.y, targetScroll = light.scroll;
    let previousY = window.scrollY, touchY = null;

    function draw() {
      if (host.style.visibility === 'hidden') return;
      if (material) {
        material.draw();
      } else {
        // The same screenshot lettering remains interactive on software-only clients.
        const position = (50+25*light.x)+'% '+(50+22*light.y+16*light.scroll)+'%';
        for (const word of fallback) {
          word.style.backgroundSize = '190% 240%';
          word.style.backgroundPosition = position;
        }
      }
    }
    function resize() {
      box = host.getBoundingClientRect();
      if (material && box.width && box.height) {
        const ratio = Math.min(window.devicePixelRatio||1,2,2048/box.width,1536/box.height);
        material.resize(box.width,box.height,ratio);
      }
      draw();
    }
    function initMaterial() {
      if (!images || !gl || gl.isContextLost() || disposed) return;
      try {
        material = prepareMaterial(gl,images);
        resize();
        host.classList.add('glass-ready');
        if (images.environment) host.dataset.glassProbe = 'seedance';
      } catch {
        material?.destroy();
        material = null;
        draw();
      }
    }
    function contextLost(event) {
      event.preventDefault();
      material = null;
      host.classList.remove('glass-ready');
      delete host.dataset.glassProbe;
      draw();
    }

    function tick(now) {
      frame = 0;
      if (disposed || document.hidden || !visible) return;
      const step = 1-Math.exp(-Math.min(40,Math.max(1,now-last))*.016);
      last = now;
      light.x += (targetX-light.x)*step;
      light.y += (targetY-light.y)*step;
      light.scroll += (targetScroll-light.scroll)*step;
      draw();
      for (const listener of listeners) listener(light);
      if (Math.abs(light.x-targetX)+Math.abs(light.y-targetY)+Math.abs(light.scroll-targetScroll)>.001) request();
    }
    function request() {
      if (!frame && !disposed && visible && !document.hidden) {
        frame = requestAnimationFrame(tick);
      }
    }
    function pointer(event) {
      if (quiet.matches || !visible || !box.width || event.pointerType === 'touch') return;
      targetX = clamp(2*(event.clientX-box.left)/box.width-1);
      targetY = clamp(2*(event.clientY-box.top)/box.height-1);
      request();
    }
    function scrollBy(delta) {
      if (quiet.matches || !visible || !delta) return;
      targetScroll = clamp(targetScroll+delta/Math.max(160,box.height*.53));
      request();
    }
    function wheel(event) {
      scrollBy(event.deltaY*(event.deltaMode===1 ? 16 : event.deltaMode===2 ? box.height : 1));
    }
    function scrollPage() {
      const next = window.scrollY;
      box = host.getBoundingClientRect();
      scrollBy(next-previousY);
      previousY = next;
    }
    function touchStart(event) { touchY = event.touches[0]?.clientY; }
    function touchMove(event) {
      const next = event.touches[0]?.clientY;
      if (next!=null && touchY!=null) scrollBy(touchY-next);
      touchY = next;
    }
    function touchEnd() { touchY = null; }
    function motionPreference() {
      if (quiet.matches) {
        targetX = light.x = -.24;
        targetY = light.y = -.23;
        targetScroll = light.scroll = 0;
      }
      request();
    }

    const events = [[window,'pointermove',pointer],[window,'wheel',wheel],
      [window,'scroll',scrollPage],[window,'touchstart',touchStart],[window,'touchmove',touchMove],
      [window,'touchend',touchEnd],[window,'touchcancel',touchEnd],[document,'visibilitychange',request]];
    for (const [node,name,fn] of events) node.addEventListener(name,fn,{capture:true,passive:true});
    const sizeObserver = new ResizeObserver(resize);
    sizeObserver.observe(host);
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) request();
    });
    visibility.observe(host);
    quiet.addEventListener('change',motionPreference);
    canvas.addEventListener('webglcontextlost',contextLost);
    canvas.addEventListener('webglcontextrestored',initMaterial);
    resize();
    if (quiet.matches) motionPreference();
    // Configure once. During interaction only one vec3 and one draw call change.
    Promise.all([load('glass-relief.png'),load('glass-studio.webp'),load('glass-reflection.webp').catch(() => null)])
      .then(([relief,studio,environment]) => {
        if (disposed) return;
        images = {relief,studio,environment};
        gl = canvas.getContext('webgl',{alpha:true,depth:false,stencil:false,antialias:false,premultipliedAlpha:true});
        initMaterial();
      }).catch(() => {});

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      sizeObserver.disconnect();
      visibility.disconnect();
      quiet.removeEventListener('change',motionPreference);
      for (const [node,name,fn] of events) node.removeEventListener(name,fn,true);
      canvas.removeEventListener('webglcontextlost',contextLost);
      canvas.removeEventListener('webglcontextrestored',initMaterial);
      material?.destroy();
      canvas.remove();
      host.classList.remove('glass-ready');
      delete host.dataset.glassProbe;
      for (const word of fallback) {
        word.style.removeProperty('background-size');
        word.style.removeProperty('background-position');
      }
    };
  }
  return {mount,subscribeLight};
})();
