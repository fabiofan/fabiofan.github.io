// Use the cover's relief shader and Seedance reflection probe on these letterforms.
(() => {
  'use strict';
  const art = window.vibeGlassArt;
  if (!art || !window.CSS || !(CSS.supports('mask-size', 'contain') || CSS.supports('-webkit-mask-size', 'contain'))) return;

  const vertexSource = `
    attribute vec2 position;
    uniform vec4 bounds;
    uniform float bevel;
    varying vec2 vScreen, vRelief, vLetter;
    varying float vBevel;
    void main() {
      vScreen = bounds.xy + position * bounds.zw - .5;
      vRelief = position;
      vLetter = position - .5;
      vBevel = bevel;
      gl_Position = vec4(position.x * 2. - 1., 1. - 2. * position.y, 0., 1.);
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

  const words = new Map();
  const surface = document.createElement('canvas');
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const light = {x: -.24, y: -.23, scroll: 0};
  const target = {...light};
  let gl, material, images, pendingFrame = 0, previousTime = 0, needsLayout = true;
  const visible = () => !document.hidden && [...words.values()].some(word => word.visible);
  const clamp = n => Math.max(-1, Math.min(1, n));

  function requestDraw() {
    if (!pendingFrame && visible()) pendingFrame = requestAnimationFrame(draw);
  }
  function invalidateLayout() {
    needsLayout = true;
    requestDraw();
  }
  const sizeObserver = new ResizeObserver(invalidateLayout);
  const visibilityObserver = new IntersectionObserver(entries => {
    for (const entry of entries) words.get(entry.target).visible = entry.isIntersecting;
    invalidateLayout();
  });

  function collectWords() {
    for (const node of document.querySelectorAll('[data-glass-word]')) {
      if (words.has(node)) continue;
      const key = node.dataset.glassWord;
      const shape = art.words[key];
      if (!shape) continue;
      node.style.setProperty('--glass-mask', 'url("' + shape.mask + '")');
      if (shape.still) node.style.setProperty('--glass-still', 'url("' + shape.still + '")');
      node.style.setProperty('--glass-ratio', shape.width + ' / ' + shape.height);
      node.classList.add('glass-ink');
      words.set(node, {node, key, shape, visible: true});
      sizeObserver.observe(node);
      visibilityObserver.observe(node);
    }
    invalidateLayout();
  }

  function loadImage(url) {
    const img = new Image();
    img.src = url;
    return img.decode().then(() => img);
  }
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw Error('Glass shader unavailable');
    }
    return shader;
  }
  function upload(image) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    return texture;
  }
  function prepareMaterial() {
    try {
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
        const shader = compile(type, source);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Glass program unavailable');
      gl.useProgram(program);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0,0, 1,0, 0,1, 1,1]), gl.STATIC_DRAW);
      const pos = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(pos);
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      const uniform = key => gl.getUniformLocation(program, key);
      const reliefs = Object.fromEntries(Object.keys(art.words).map(key => [key, upload(images[key])]));
      for (const [unit,key] of [[1,'studio'], [2,'environment']]) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        upload(images[key]);
        gl.uniform1i(uniform(key), unit);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(uniform('relief'), 0);
      gl.uniform1f(uniform('useEnvironment'), 1);
      material = {reliefs, bounds: uniform('bounds'), bevel: uniform('bevel'), light: uniform('light')};
      invalidateLayout();
    } catch {
      useFallback();
    }
  }
  function useFallback() {
    material = null;
    for (const word of words.values()) {
      word.node.classList.remove('is-shaded');
      word.canvas?.remove();
      word.canvas = null;
    }
    invalidateLayout();
  }
  function measure(active) {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    let maxWidth = 1, stripHeight = 0;
    for (const word of active) {
      const r = word.node.getBoundingClientRect();
      const y = quiet.matches ? .5 - r.height / (2 * innerHeight) : r.top / innerHeight;
      word.bounds = [r.left/innerWidth, y, r.width/innerWidth, r.height/innerHeight];
      word.width = Math.max(1, Math.round(r.width * ratio));
      word.height = Math.max(1, Math.round(r.height * ratio));
      word.offset = stripHeight;
      maxWidth = Math.max(maxWidth, word.width);
      stripHeight += word.height;
      if (material && !word.canvas) {
        word.canvas = document.createElement('canvas');
        word.canvas.setAttribute('aria-hidden', 'true');
        word.context = word.canvas.getContext('2d');
        word.node.append(word.canvas);
      }
      if (word.canvas) {
        if (word.canvas.width !== word.width) word.canvas.width = word.width;
        if (word.canvas.height !== word.height) word.canvas.height = word.height;
      }
    }
    if (material) {
      if (surface.width !== maxWidth) surface.width = maxWidth;
      if (surface.height !== stripHeight) surface.height = stripHeight;
    }
    needsLayout = false;
  }
  function draw(now) {
    pendingFrame = 0;
    if (!visible()) return;
    const active = [...words.values()].filter(word => word.visible);
    if (needsLayout) measure(active);
    const step = 1 - Math.exp(-.016 * Math.min(40, Math.max(1, now - previousTime)));
    previousTime = now;
    for (const key of ['x', 'y', 'scroll']) light[key] += (target[key] - light[key]) * step;
    if (material) {
      // One WebGL context shades all visible words as a strip. Only the letter
      // rectangles are copied to the page, including the small inline AI mark.
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(material.light, light.x, light.y, light.scroll);
      for (const word of active) {
        gl.viewport(0, surface.height - word.offset - word.height, word.width, word.height);
        gl.bindTexture(gl.TEXTURE_2D, material.reliefs[word.key]);
        gl.uniform4fv(material.bounds, word.bounds);
        gl.uniform1f(material.bevel, word.shape.bevel);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      for (const word of active) {
        word.context.globalCompositeOperation = 'copy';
        word.context.drawImage(surface, 0, word.offset, word.width, word.height, 0, 0, word.width, word.height);
        word.node.classList.add('is-shaded');
      }
    } else {
      for (const {node} of active) {
        node.style.setProperty('--lamp-x', (50 + 39 * light.x) + '%');
        node.style.setProperty('--lamp-y', (50 + 33 * light.y + 16 * light.scroll) + '%');
      }
    }
    if (Math.abs(light.x-target.x) + Math.abs(light.y-target.y) + Math.abs(light.scroll-target.scroll) > .001) requestDraw();
  }

  function scrollLight() {
    const scene = document.querySelector('.scene-current');
    const distance = scene ? (scene.dataset.scene === 'top' ? 0 : innerHeight) + scene.scrollTop : scrollY;
    target.scroll = quiet.matches ? 0 : clamp(distance / Math.max(160, innerHeight * .53));
    invalidateLayout();
  }
  window.addEventListener('pointermove', event => {
    if (quiet.matches || event.pointerType === 'touch' || !visible()) return;
    target.x = clamp(2 * event.clientX / innerWidth - 1);
    target.y = clamp(2 * event.clientY / innerHeight - 1);
    requestDraw();
  }, {passive:true});
  window.addEventListener('scroll', scrollLight, {passive:true, capture:true});
  document.addEventListener('vibe-scene-change', scrollLight);
  window.addEventListener('resize', scrollLight, {passive:true});
  window.addEventListener('pageshow', scrollLight);
  document.addEventListener('visibilitychange', invalidateLayout);
  quiet.addEventListener('change', () => {
    if (quiet.matches) {
      Object.assign(light, {x:-.24, y:-.23, scroll:0});
      Object.assign(target, light);
    }
    scrollLight();
  });
  document.addEventListener('vibe-lettering-ready', collectWords, {once:true});
  collectWords();
  scrollLight();
  surface.addEventListener('webglcontextlost', event => { event.preventDefault(); useFallback(); });
  surface.addEventListener('webglcontextrestored', () => { if (images) prepareMaterial(); });
  gl = surface.getContext('webgl', {alpha:true, depth:false, stencil:false, antialias:false, premultipliedAlpha:true});
  if (gl) {
    const sources = {studio:art.studio, environment:art.environment};
    for (const [key, shape] of Object.entries(art.words)) sources[key] = shape.relief;
    Promise.all(Object.entries(sources).map(async ([key,url]) => [key, await loadImage(url)]))
      .then(entries => { images = Object.fromEntries(entries); if (!gl.isContextLost()) prepareMaterial(); })
      .catch(useFallback);
  }
})();
