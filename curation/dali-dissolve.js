// Draw only when the scroll position or the size changes. The grain field is
// fixed in the frame, so retracing a transition gives exactly the same image.
(() => {
  const vertex = `
    attribute vec2 corner;
    varying vec2 uv;
    void main() {
      uv = vec2(0.5 + 0.5 * corner.x, 0.5 - 0.5 * corner.y);
      gl_Position = vec4(corner, 0.0, 1.0);
    }
  `;
  const fragment = `
    precision highp float;
    varying vec2 uv;
    uniform sampler2D outgoing, incoming, noiseTile;
    uniform vec4 cropA, cropB;
    uniform vec2 frameSize;
    uniform vec3 matte;
    uniform float progress;

    void main() {
      vec2 a = uv * cropA.xy + cropA.zw;
      vec2 b = uv * cropB.xy + cropB.zw;
      vec2 px = uv * frameSize;
      // Broad, soft patches break into smaller islands, then individual grains.
      // The texture tile is 128 texels wide. Sizes below are CSS pixels.
      float radius = clamp(min(frameSize.x, frameSize.y) * 0.095, 35.0, 100.0);
      vec3 cloud = texture2D(noiseTile, px / (128.0 * radius) + vec2(0.27, 0.61)).rgb;
      vec3 edge = texture2D(noiseTile, px / (128.0 * 12.0) + vec2(0.37, 0.13)).rgb;
      vec3 grain = texture2D(noiseTile, px / (128.0 * 1.65)).rgb;
      float density = dot(vec3(cloud.r, edge.g, grain.b), vec3(0.53, 0.23, 0.24));
      float field = density * 0.71 + uv.x * 0.23 + (1.0 - uv.y) * 0.06;
      float threshold = clamp((field - 0.5) * 1.50 + 0.50, 0.23, 0.77);
      float change = smoothstep(threshold - 0.23, threshold + 0.23, progress);
      float blend = mix(change, smoothstep(0.0, 1.0, progress), 0.47);
      float rim = 4.0 * change * (1.0 - change);
      vec2 drift = ((edge.rg - 0.5) * 5.0 + (grain.rg - 0.5) * 2.4) * rim / frameSize;
      vec4 left = texture2D(outgoing, a + drift * cropA.xy);
      vec4 right = texture2D(incoming, b - drift * cropB.xy * 0.55);
      vec4 exposure = mix(left, right, blend);
      // Grain belongs to the photograph. Uncovered parts of the stage stay still.
      exposure.rgb += exposure.rgb * (exposure.a - exposure.rgb) * (0.30 * rim * smoothstep(0.68, 0.97, grain.r));
      gl_FragColor = vec4(exposure.rgb + matte * (1.0 - exposure.a), 1.0);
    }
  `;

  function makeProgram(gl) {
    const program = gl.createProgram();
    if (!program) return null;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      if (!shader) {
        gl.deleteProgram(program);
        return null;
      }
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
    gl.deleteProgram(program);
    return null;
  }

  function setupTexture(gl, unit, wrap) {
    const texture = gl.createTexture();
    if (!texture) throw new Error('No WebGL texture available');
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return texture;
  }

  function fillGrain(gl) {
    const size = 128;
    const pixels = new Uint8Array(size * size * 4);
    let seed = 127081;
    for (let i = 0; i < pixels.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      pixels[i] = seed >>> 24;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  }

  function setCrop(gl, uniform, image, width, height) {
    const ratio = (width / height) / (image.naturalWidth / image.naturalHeight);
    const scaleX = Math.min(1, ratio);
    const scaleY = Math.min(1, 1 / ratio);
    const focus = image.dataset.focus || '0.5 0.5';
    const [x, y] = focus.split(/\s+/).map(Number);
    gl.uniform4f(uniform, scaleX, scaleY, (1 - scaleX) * x, (1 - scaleY) * y);
  }

  window.createDaliDissolve = function (canvas) {
    const gl = canvas.getContext('webgl', {
      alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power'
    });
    if (!gl) return null;
    const program = makeProgram(gl);
    if (!program) return null;
    const buffer = gl.createBuffer();
    let noise;
    const textures = new Map();
    const blocked = new Set();
    let disposed = false;

    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const texture of textures.values()) gl.deleteTexture(texture);
      textures.clear();
      gl.deleteTexture(noise || null);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    }

    if (!buffer) {
      dispose();
      return null;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const uniforms = {};
    for (const name of ['outgoing', 'incoming', 'noiseTile', 'frameSize', 'progress', 'cropA', 'cropB', 'matte']) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    gl.uniform1i(uniforms.outgoing, 0);
    gl.uniform1i(uniforms.incoming, 1);
    gl.uniform1i(uniforms.noiseTile, 2);
    const stageColor = getComputedStyle(canvas.closest('.film-stage') || canvas).backgroundColor;
    const rgb = stageColor.match(/[\d.]+/g).slice(0, 3).map(channel => Number(channel) / 255);
    gl.uniform3fv(uniforms.matte, rgb);
    try {
      noise = setupTexture(gl, 2, gl.REPEAT);
      fillGrain(gl);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    } catch {
      dispose();
      return null;
    }

    function bindImage(image, unit) {
      const source = image.currentSrc || image.src;
      if (!source || !image.complete || !image.naturalWidth || blocked.has(source)) return false;
      const cached = textures.get(source);
      if (cached) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, cached);
        return true;
      }
      let texture;
      try {
        texture = setupTexture(gl, unit, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        if (gl.getError() !== gl.NO_ERROR) throw new Error('Image texture upload failed');
      } catch {
        gl.deleteTexture(texture || null);
        blocked.add(source);
        return false;
      }
      textures.set(source, texture);
      return true;
    }

    function draw(imageA, imageB, progress) {
      if (disposed || gl.isContextLost() || !imageA || !imageB) return false;
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height || !bindImage(imageA, 0) || !bindImage(imageB, 1)) return false;
      const scale = Math.min(window.devicePixelRatio || 1, 1.6, 2048 / Math.max(width, height),
        Math.sqrt(1900000 / (width * height)));
      const pixelWidth = Math.max(1, Math.round(width * scale));
      const pixelHeight = Math.max(1, Math.round(height * scale));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      setCrop(gl, uniforms.cropA, imageA, width, height);
      setCrop(gl, uniforms.cropB, imageB, width, height);
      gl.uniform2f(uniforms.frameSize, width, height);
      gl.uniform1f(uniforms.progress, Math.min(1, Math.max(0, progress)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    }
    return { draw, dispose };
  };
})();

