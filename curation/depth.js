(() => {
  'use strict';

  // A single photograph cannot supply the reverse side of an object. Keep the
  // viewing baseline short and intersect the closest surface along each ray.
  const vertex = `
    attribute vec2 corner;
    varying vec2 screenUV;
    void main() {
      screenUV = vec2(corner.x * .5 + .5, .5 - corner.y * .5);
      gl_Position = vec4(corner, 0.0, 1.0);
    }`;

  const fragment = `
    precision highp float;
    varying vec2 screenUV;
    uniform sampler2D photograph;
    uniform sampler2D relief;
    uniform vec2 frameSize;
    uniform vec2 photoSize;
    uniform vec2 focusPosition;
    uniform vec2 eye;
    uniform float clarity;

    void main() {
      vec2 scaled = photoSize * max(frameSize.x / photoSize.x, frameSize.y / photoSize.y);
      vec2 base = (screenUV * frameSize - (frameSize - scaled) * focusPosition) / scaled;
      // Uncovered areas at the edge of a single source are outside the aperture.
      vec2 baseline = eye * min(frameSize, vec2(1300.0, 900.0)) * vec2(.026, .018) / scaled;
      vec2 margin = abs(baseline) * .66;
      base = mix(margin, vec2(1.)-margin, base);
      vec2 top = base + baseline * .60;
      float front = 1.;
      float back = 0.;
      for (int i=0; i<=18; i++) {
        float z = 1. - float(i)/18.;
        vec2 at = top - baseline * (1. - z);
        if (texture2D(relief, at).r >= z) {
          back = z;
          front = min(1.,z+1./18.);
          break;
        }
      }
      for (int i=0; i<4; i++) {
        float z = (front+back)*.5;
        vec2 at = top - baseline * (1. - z);
        if (texture2D(relief, at).r >= z) back=z;
        else front=z;
      }
      vec2 uv = top - baseline * (1. - (back+front)*.5);
      // At a silhouette, a newly visible sliver has no matching pixels in a
      // monocular source. Extend the background side into just that sliver,
      // instead of stretching the nearest skin, hair or frame across it.
      float travelPx = length(baseline * photoSize);
      vec2 stepUV = baseline / max(1., travelPx);
      float foregroundZ = texture2D(relief,uv - stepUV*3.).r;
      float backgroundZ = texture2D(relief,uv + stepUV*3.).r;
      float edge = smoothstep(.035,.18,foregroundZ - backgroundZ)
                 * smoothstep(1.,6.,travelPx);
      float missing = clamp((front+back)*.5 - backgroundZ,0.,.65);
      vec2 adjacentBackground = uv + baseline*missing + stepUV*1.5;
      uv = mix(uv, adjacentBackground, edge);
      vec3 rgb = texture2D(photograph, uv).rgb;
      // A bounded, luminance-only high pass. No synthetic texture is added to
      // faces, lettering or the artwork. Sampling in displayed pixels avoids
      // sharpening sensor noise when the large original has been scaled down.
      vec2 d = max(1./photoSize, 0.80/scaled);
      vec3 average = (texture2D(photograph, uv+vec2(d.x,0.)).rgb
                    + texture2D(photograph, uv-vec2(d.x,0.)).rgb
                    + texture2D(photograph, uv+vec2(0.,d.y)).rgb
                    + texture2D(photograph, uv-vec2(0.,d.y)).rgb)*.25;
      float detail = clamp(dot(rgb-average,vec3(.2126,.7152,.0722)), -.046, .046);
      gl_FragColor = vec4(clamp(rgb+detail*clarity,0.,1.),1.);
    }`;

  function makeProgram(gl) {
    const program = gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) {
        gl.deleteShader(shader); gl.deleteProgram(program); return null;
      }
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (gl.getProgramParameter(program,gl.LINK_STATUS)) return program;
    gl.deleteProgram(program);
    return null;
  }

  const noMotion = {destroy() {}};

  function mount({layer,image,key,index,reduce}) {
    const scene = window.venueScenes?.[key]?.[index];
    if (reduce || !scene || !image.naturalWidth || !window.WebGLRenderingContext) return noMotion;

    const canvas = document.createElement('canvas');
    canvas.className = 'venue-depth-photo';
    canvas.setAttribute('aria-hidden','true');
    const map = new Image();
    const events = new AbortController();
    const {signal} = events;
    let resources = null;
    let observer = null;
    let raf = 0;
    let lastTime = 0;
    let startTime = 0;
    let introduction = true;
    let width=0, height=0;
    let eyeX=0, eyeY=0, targetX=0, targetY=0;

    function free() {
      if (!resources) return;
      const {gl,program,buffer,textures} = resources;
      resources=null;
      for (const texture of textures) gl.deleteTexture(texture);
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      // Browsing all twelve scenes must not exhaust the browser's context quota.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    function destroy() {
      if (signal.aborted) return;
      events.abort();
      cancelAnimationFrame(raf);
      observer?.disconnect();
      canvas.remove();
      free();
    }
    function allocate() {
      const gl = canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
      if (!gl) return false;
      const program = makeProgram(gl);
      resources={gl,program,buffer:null,textures:[]};
      if (!program) return false;
      gl.useProgram(program);
      const buffer = resources.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      const corner=gl.getAttribLocation(program,'corner');
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner,2,gl.FLOAT,false,0,0);
      const names=['photograph','relief','frameSize','photoSize','focusPosition','eye','clarity'];
      const uniforms=Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(program,name)]));
      resources.uniforms=uniforms;
      [image,map].forEach((img,i)=>{
        const tex=gl.createTexture();
        resources.textures.push(tex);
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
        gl.uniform1i(i===0?uniforms.photograph:uniforms.relief,i);
      });
      gl.uniform2f(uniforms.photoSize,image.naturalWidth,image.naturalHeight);
      const pos=scene.position.split(' ').map(s=>parseFloat(s)*.01);
      gl.uniform2f(uniforms.focusPosition,pos[0],pos[1]);
      gl.uniform1f(uniforms.clarity,image.naturalWidth<1550 ? .44 : .23);
      return gl.getError()===gl.NO_ERROR;
    }

    function requestDraw() {
      if (!raf && !signal.aborted && resources) raf=requestAnimationFrame(draw);
    }
    function resize() {
      width=layer.clientWidth; height=layer.clientHeight;
      if (!width || !height) return;
      const maxPixels = matchMedia('(pointer:coarse)').matches ? 1_500_000 : 3_300_000;
      const scale=Math.min(devicePixelRatio || 1,Math.sqrt(maxPixels/(width*height)),2);
      canvas.width=Math.max(1,Math.round(width*scale));
      canvas.height=Math.max(1,Math.round(height*scale));
      requestDraw();
    }
    function draw(t) {
      raf=0;
      if (signal.aborted || !resources || !width || !height || document.hidden) return;
      if (!startTime) startTime=t;
      const phase=Math.min(1,(t-startTime)/1150);
      // A brief lean into the photograph introduces the relief even before
      // the first pointer movement. The view settles and rendering goes idle.
      if (introduction) {
        const wave=Math.sin(phase*Math.PI);
        targetX=wave*({dali:.70,morandi:-.50,forum:.53}[key] ?? .5);
        targetY=wave*(key==='morandi'?.30:-.13);
        if (phase>=1) introduction=false;
      }
      const dt=Math.min(80,Math.max(1,t-(lastTime||t-16)));
      lastTime=t;
      const settle=1-Math.exp(-dt/95);
      eyeX+=(targetX-eyeX)*settle; eyeY+=(targetY-eyeY)*settle;
      const {gl,uniforms}=resources;
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(uniforms.frameSize,width,height);
      gl.uniform2f(uniforms.eye,eyeX,eyeY);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      canvas.dataset.ready='';
      if (introduction || Math.abs(targetX-eyeX)+Math.abs(targetY-eyeY)>.002) requestDraw();
    }

    function move(x,y) {
      introduction=false;
      targetX=Math.max(-1,Math.min(1,x));
      targetY=Math.max(-1,Math.min(1,y));
      requestDraw();
    }
    function pointer(e) {
      if (!e.isPrimary || !layer.isConnected || document.querySelector('dialog[open]')) return;
      if (e.pointerType==='touch' && e.target.closest?.('button,a,input,select,textarea,[role=button]')) return;
      const r=layer.getBoundingClientRect();
      if (!r.width || !r.height) return;
      move(((e.clientX-r.left)/r.width-.5)*2,((e.clientY-r.top)/r.height-.5)*2);
    }
    function finishPointer(e) {
      if (e.pointerType==='touch' || e.type==='pointercancel' || e.type==='pointerleave') move(0,0);
    }
    async function start() {
      try {
        map.src=new URL(scene.file.replace(/\.webp$/,'-depth.png'),image.currentSrc || image.src).href;
        await map.decode();
        if (signal.aborted) return;
        if (!allocate()) { destroy(); return; }
        layer.append(canvas);
        observer=new ResizeObserver(resize);
        observer.observe(layer);
        resize();
        const surface=layer.closest('section')||layer.parentElement;
        surface.addEventListener('pointermove',pointer,{passive:true,signal});
        surface.addEventListener('pointerdown',pointer,{passive:true,signal});
        for (const type of ['pointerleave','pointerup','pointercancel']) {
          surface.addEventListener(type,finishPointer,{passive:true,signal});
        }
        document.addEventListener('visibilitychange',requestDraw,{signal});
        canvas.addEventListener('webglcontextlost',destroy,{signal});
      } catch {
        // Local-file security, disabled GPU, or an unavailable map leaves the
        // photograph intact, including full-frame reading and navigation.
        destroy();
      }
    }
    start();
    return {destroy};
  }
  window.venueDepth={mount};
})();
