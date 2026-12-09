/* The original second-screen lens is separated into its glass, room and stars. */
window.PortfolioLensOptics = (() => {
  const frame = { width: 704, height: 396, cx: 351.8, cy: 196.8, rx: 155.9, ry: 160.2 };
  const starPositions = [
    [248, 59, -26, -20], [458, 58, 32, -24],
    [254, 336, -22, 22], [457, 336, 36, 27]
  ];
  const starTiming = [[.05,.41,.56], [.14,.50,.68], [.23,.59,.79], [.32,.68,.90]];
  const length = 1.12;
  const plateScales = [1,1.006,1.017,1.041,1.074,1.135,1.230,1.326,1.449];

  function smooth(start, end, value) {
    const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
    return t * t * (3 - 2 * t);
  }

  function load(url) {
    const image = new Image();
    image.src = url;
    return image.decode().then(() => image);
  }

  const vertexSource = `
    attribute vec2 position;
    uniform vec2 viewport;
    varying vec2 pixel;
    void main() {
      pixel = vec2(.5 + position.x * .5, .5 - position.y * .5) * viewport;
      gl_Position = vec4(position, 0., 1.);
    }
  `;

  const fragmentSource = `
    precision highp float;
    varying vec2 pixel;
    uniform sampler2D atlas;
    uniform sampler2D field;
    uniform vec3 lens;
    uniform vec4 origin;
    uniform vec4 motion;
    uniform vec4 fades;
    uniform vec2 dissolve;
    uniform vec2 plateScale;
    uniform vec4 starPosition[4];
    uniform vec4 starTravel;
    uniform vec4 starLight;
    const vec2 frameSize = vec2(704.,396.);
    const vec2 margin = vec2(1.5);

    vec3 source(vec2 at, float tile) {
      vec2 cell = vec2(mod(tile, 4.), floor(tile / 4.));
      vec2 uv = clamp(at, margin, frameSize - margin) / frameSize;
      return texture2D(atlas, (cell + uv) / vec2(4.,5.)).rgb;
    }

    float inside(vec2 at) {
      vec2 extent = min(at, frameSize - at);
      return smoothstep(0., 49., min(extent.x,extent.y));
    }

    vec4 premultiply(vec3 rgb, float opacity) { return vec4(rgb * opacity, opacity); }
    vec4 over(vec4 back, vec4 front) { return front + back * (1. - front.a); }

    void main() {
      vec2 at = (pixel - lens.xy) / lens.z;
      vec2 center = origin.xy;
      vec2 radii = origin.zw;
      vec2 offset = at - center;
      vec2 relative = offset / radii;
      float radius = length(relative);
      float aperture = radius / motion.x;
      float rimAperture = radius / motion.z;
      float tile = floor(motion.w);
      float blend = fract(motion.w);
      float barrel = .11 * (1. - motion.y) * smoothstep(.40,.66,radius) * (1. - smoothstep(.80,1.17,radius));
      float alignRim = smoothstep(.59,.90,aperture);
      vec2 projection = center + offset * (1. - barrel);
      vec2 faceLocal = projection - vec2(367.,195.);
      float influence = dissolve.x * (1. - smoothstep(.56,.96,length(faceLocal / vec2(128.,145.))));
      projection.x += .37 * influence * faceLocal.x * exp(-abs(faceLocal.x) / 62.);
      projection.y += influence * (.035 * faceLocal.x + .028 * faceLocal.y);
      vec2 photoA = mix(projection, center + offset * plateScale.x / motion.x, alignRim);
      vec2 photoB = mix(projection, center + offset * plateScale.y / motion.x, alignRim);
      vec3 behind = mix(source(photoA, tile), source(photoB, min(8., tile + 1.)), blend);

      vec3 clean = texture2D(field, clamp(at / frameSize, vec2(0.), vec2(1.))).rgb;
      vec4 stage = premultiply(clean, fades.y * inside(at));
      float edgeSeparation = smoothstep(.016,.11,motion.z / motion.x - 1.);
      float recedingEdge = .08 * edgeSeparation;
      float roomMask = (1. - smoothstep(.915 - recedingEdge,.984 - recedingEdge,aperture)) *
        mix(inside(photoA),inside(photoB),blend);
      float faceMask = 1. - smoothstep(.78,1.11,length((projection - vec2(366.,220.)) / vec2(151.,178.)));
      float exposed = roomMask * fades.z * (1. - faceMask * dissolve.y);
      stage = over(stage, premultiply(behind, exposed));

      vec2 redA = center + offset * plateScale.x / motion.z;
      vec2 redB = center + offset * plateScale.y / motion.z;
      vec3 red = mix(source(redA, tile), source(redB, min(8., tile + 1.)), blend);
      float annulus = smoothstep(.825,.900,rimAperture) * (1. - smoothstep(1.016,1.040,rimAperture));
      float edge = mix(inside(redA), inside(redB), blend);
      stage = over(stage, premultiply(red, annulus * edge * fades.w));

      for (int i=0; i<4; i++) {
        vec2 original = starPosition[i].xy;
        float flight = starTravel[i];
        vec2 swept = center + (original - center) * (1. + .32 * (motion.x - 1.));
        vec2 displacement = at - swept - starPosition[i].zw * flight;
        vec2 starPoint = original + displacement / (1. - .46 * flight);
        float starMask = 1. - smoothstep(9., 14., length(starPoint - original));
        vec3 background = texture2D(field, clamp(starPoint / frameSize, vec2(0.), vec2(1.))).rgb;
        vec3 light = max(vec3(0.), source(starPoint, 0.) - background);
        vec3 emission = light * starMask * starLight[i];
        stage.rgb += emission;
        stage.a = min(1.,max(stage.a,max(emission.r,max(emission.g,emission.b))));
      }

      float firstMask = max(inside(at), 1. - smoothstep(1.01,1.07,radius));
      vec4 first = premultiply(source(at, 0.), firstMask);
      gl_FragColor = mix(first, stage, fades.x);
    }
  `;

  function webglRenderer(canvas, atlas, field) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) return null;

    function shader(type, source) {
      const node = gl.createShader(type);
      gl.shaderSource(node, source);
      gl.compileShader(node);
      if (!gl.getShaderParameter(node, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(node));
      return node;
    }

    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    for (const [slot, name, image] of [[0, 'atlas', atlas], [1, 'field', field]]) {
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.uniform1i(gl.getUniformLocation(program, name), slot);
    }
    const names = ['viewport', 'lens', 'origin', 'motion', 'fades', 'dissolve', 'plateScale', 'starPosition[0]', 'starTravel', 'starLight'];
    const uniform = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]));
    gl.uniform4f(uniform.origin, frame.cx, frame.cy, frame.rx, frame.ry);
    gl.uniform4fv(uniform['starPosition[0]'], starPositions.flat());
    return (view, params) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniform.viewport, view.width, view.height);
      gl.uniform3f(uniform.lens, view.x, view.y, view.scale);
      gl.uniform4fv(uniform.motion, params.motion);
      gl.uniform4fv(uniform.fades, params.fades);
      gl.uniform2fv(uniform.dissolve, params.dissolve);
      gl.uniform2fv(uniform.plateScale, params.plateScale);
      gl.uniform4fv(uniform.starTravel, params.starTravel);
      gl.uniform4fv(uniform.starLight, params.starLight);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  }

  function canvasRenderer(canvas, atlas, field) {
    const context = canvas.getContext('2d');
    return (view, { motion, fades, dissolve, plateScale, starTravel, starLight }) => {
      const { width, height, x, y, scale } = view;
      const cx = x + frame.cx * scale;
      const cy = y + frame.cy * scale;
      const drawAtlas = (tile, zoom) => context.drawImage(atlas,
        tile % 4 * frame.width, Math.floor(tile / 4) * frame.height, frame.width, frame.height,
        cx - frame.cx * scale * zoom, cy - frame.cy * scale * zoom,
        frame.width * scale * zoom, frame.height * scale * zoom);
      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      context.clearRect(0, 0, width, height);
      context.globalAlpha = fades[1];
      context.drawImage(field, x, y, frame.width * scale, frame.height * scale);
      context.save();
      context.beginPath();
      context.ellipse(cx, cy, frame.rx * .95 * scale * motion[0], frame.ry * .95 * scale * motion[0], 0, 0, Math.PI * 2);
      context.clip();
      context.globalAlpha = fades[2];
      const tile = Math.floor(motion[3]);
      drawAtlas(tile, motion[0] / plateScale[0]);
      context.restore();
      if (dissolve[1]) {
        context.save();
        context.translate(x+367*scale,y+218*scale);
        context.scale(1,200/167);
        context.globalCompositeOperation='destination-out';
        context.globalAlpha=1;
        const shade=context.createRadialGradient(0,0,143*scale,0,0,173*scale);
        shade.addColorStop(0,'#000');
        shade.addColorStop(1,'#0000');
        context.fillStyle=shade;
        context.fillRect(-173*scale,-173*scale,346*scale,346*scale);
        context.restore();
      }
      context.save();
      context.beginPath();
      context.ellipse(cx, cy, frame.rx * 1.038 * scale * motion[2], frame.ry * 1.038 * scale * motion[2], 0, 0, Math.PI * 2);
      context.ellipse(cx, cy, frame.rx * .822 * scale * motion[2], frame.ry * .822 * scale * motion[2], 0, 0, Math.PI * 2);
      context.clip('evenodd');
      context.globalAlpha = fades[3];
      drawAtlas(tile, motion[2] / plateScale[0]);
      context.restore();
      for (const [index, [sx, sy, dx, dy]] of starPositions.entries()) {
        const flight = starTravel[index];
        const size = 22 * scale * (1 - .46 * flight);
        context.globalAlpha = Math.min(1, starLight[index]);
        context.drawImage(atlas, sx - 11, sy - 11, 22, 22,
          cx + ((sx - frame.cx) * (1 + .32 * (motion[0] - 1)) + dx * flight) * scale - size / 2,
          cy + ((sy - frame.cy) * (1 + .32 * (motion[0] - 1)) + dy * flight) * scale - size / 2, size, size);
      }
      if (fades[0] < 1) {
        context.globalAlpha = 1 - fades[0];
        drawAtlas(0, 1);
      }
      context.globalAlpha = 1;
    };
  }

  function mount(parent, { assets = '/media/room-orbit/' } = {}) {
    const node = document.createElement('div');
    node.className = 'room-orbit-aperture';
    node.setAttribute('aria-hidden', 'true');
    Object.assign(node.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none' });
    const addCanvas = () => {
      const canvas = document.createElement('canvas');
      Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
      node.replaceChildren(canvas);
      return canvas;
    };
    let canvas = addCanvas();
    node.hidden = true;
    parent.append(node);
    let view;
    let paint;
    let now = 0;
    let active = false;
    let ready = false;
    const loading = Promise.all([load(assets + 'lens-opening.webp'), load(assets + 'lens-field.webp')])
      .then(([atlas, field]) => {
        try {
          paint = webglRenderer(canvas, atlas, field);
        } catch {
          canvas = addCanvas();
        }
        if (!paint) paint = canvasRenderer(canvas, atlas, field);
        ready = !!paint;
        if (view) resizeSurface();
        if (active) render(now);
      }).catch(() => {});

    function resizeSurface() {
      const resolution = Math.min(devicePixelRatio || 1, 1.3, 1740 / Math.max(view.width, view.height));
      canvas.width = Math.max(1, Math.round(view.width * resolution));
      canvas.height = Math.max(1, Math.round(view.height * resolution));
    }

    function layout({ width, height }, lensFrame) {
      const { x, y } = lensFrame;
      const scale = lensFrame.scale * 1920 / frame.width;
      view = { width, height, x, y, scale };
      resizeSurface();
      if (active) render(now);
    }

    function render(time) {
      if (!view) return;
      now = Math.max(0, time);
      active = true;
      node.hidden = !ready || time >= length;
      const straight = smooth(.18, .93, now);
      const film = 1.3 * smooth(.005,.24,now) + 6.7 * smooth(.08,.70,now);
      const tileA = plateScales[Math.floor(film)];
      const tileB = plateScales[Math.min(8,Math.floor(film)+1)];
      const aperture = tileA + (tileB - tileA) * (film - Math.floor(film));
      const rim = aperture * (1 + .20 * smooth(.52,.83,now));
      const depth = smooth(.70, 1.25, now);
      if (!node.hidden) {
        const starTravel = [];
        const starLight = [];
        for (const [start, fade, end] of starTiming) {
          const blinkA = smooth(start, start + .062, now) - smooth(start + .062, start + .12, now);
          const blinkB = smooth(fade - .12, fade - .052, now) - smooth(fade - .052, fade + .026, now);
          const twinkle = 1 + .43 * blinkA + .57 * blinkB;
          starTravel.push(smooth(start, end, now));
          starLight.push(twinkle * (1 - smooth(fade, end, now)));
        }
        paint(view, {
          motion: [aperture, straight, rim, film],
          fades: [smooth(.035, .16, now), 1 - smooth(.53, length, now),
            1 - smooth(.56, 1.06, now), 1 - smooth(.44, .81, now)],
          dissolve: [smooth(.18, .59, now)*(1-smooth(.61,.70,now)), Number(now >= .704)],
          plateScale: [tileA,tileB],
          starTravel, starLight
        });
      }
      const eyeX = view.x + (365 + 4 * straight) * view.scale;
      const eyeY = view.y + (198 - 2 * straight) * view.scale;
      const h = 368 * view.scale * (1 - .06 * depth);
      const w = h * 335 / 407;
      return { x: eyeX - .616 * w, y: eyeY - .40 * h, w, h,
        tilt: 15 * (1 - depth), eyeX, eyeY, plateX:view.x,plateY:view.y,plateScale:view.scale };
    }

    function hide() {
      active = false;
      node.hidden = true;
    }

    return { node, loading, get ready() { return ready; }, layout, render, hide };
  }

  return { mount, duration: length };
})();
