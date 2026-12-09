/* Defocus in scene units. The same focal plane applies to architecture, mounts,
   artwork and luminaires. Long surfaces cross the focal plane within one mesh,
   so they also need a spatially varying material filter. */
(() => {
  'use strict';

  window.createGalleryLens = function (world) {
    const surfaces = [];
    const longSurfaces = new Set(['museum-floor', 'museum-art-wall', 'museum-ceiling',
      'museum-entry-wall', 'museum-side-wall', 'museum-return-wall', 'table-top']);
    const dot = (a, b) => a.x*b.x + a.y*b.y + a.z*b.z;
    function register(node, parentMatrix = null) {
      if (!node.matches('.gallery-plane, .museum-spotlight > span')) return;
      const transform = new DOMMatrix(getComputedStyle(node).transform);
      const matrix = parentMatrix ? parentMatrix.multiply(transform) : transform;
      if (node.matches('.museum-spotlight')) {
        Array.from(node.children).forEach(facet => register(facet, matrix));
        return;
      }
      const w = parseFloat(node.style.width), h = parseFloat(node.style.height);
      const centre = new DOMPoint(w/2, h/2).matrixTransform(matrix);
      const u = {x: matrix.m11, y: matrix.m12, z: matrix.m13};
      const v = {x: matrix.m21, y: matrix.m22, z: matrix.m23};
      const scale = Math.sqrt(Math.hypot(u.x,u.y,u.z) * Math.hypot(v.x,v.y,v.z));
      if (!Number.isFinite(w+h+scale) || !scale) return;
      const surface = {node, centre, u, v, w, h, scale, previous: null, base: node.style.filter,
        clay: node.classList.contains('clay-facet')};
      if (Array.from(node.classList).some(cls => longSurfaces.has(cls))) {
        // This layer carries only the surface material. Specular reflections and
        // actual objects on the surface retain their individual scene depths.
        const layer = node.cloneNode(false);
        layer.classList.remove('gallery-plane');
        layer.removeAttribute('id');
        layer.style.transform = 'none';
        layer.style.width = layer.style.height = '100%';
        layer.classList.add('lens-material');
        const mask = document.createElement('div');
        mask.className = 'lens-material-mask';
        mask.append(layer);
        node.prepend(mask);
        surface.layer = mask;
        surface.material = layer;
      }
      surfaces.push(surface);
    }
    Array.from(world.children).forEach(node => register(node));
    let lastCamera;
    new MutationObserver(records => {
      records.forEach(record => record.addedNodes.forEach(node => {
        if (node.nodeType === 1) register(node);
      }));
      if (lastCamera) update(...lastCamera);
    }).observe(world, {childList: true});

    function update(x, y, z, yaw, pitch, focus, aperture, focal, width, height, blurTolerance = 0) {
      lastCamera = [x, y, z, yaw, pitch, focus, aperture, focal, width, height, blurTolerance];
      const rad = Math.PI/180, cy = Math.cos(yaw*rad), sy = Math.sin(yaw*rad);
      const cp = Math.cos(pitch*rad), sp = Math.sin(pitch*rad);
      // DOM world coordinates store physical height with its sign reversed.
      const forward = {x: sy*cp, y: -sp, z: -cy*cp};
      const right = {x: cy, y: 0, z: sy};
      const down = {x: sy*sp, y: cp, z: -cy*sp};
      const screenX = width / (2*focal);
      const screenY = height / (2*focal);
      const eye = {x, y: -y, z};
      const rx = dot(right,eye), vy = dot(down,eye);
      const eyeDepth = x*forward.x - y*forward.y + z*forward.z;
      for (const s of surfaces) {
        const depth = dot(s.centre,forward) - eyeDepth;
        const du = dot(s.u,forward), dv = dot(s.v,forward);
        const extent = (Math.abs(du)*s.w + Math.abs(dv)*s.h)/2;

        const far = Math.max(1,depth+extent);
        const outside = depth+extent <= 0 || Math.abs(dot(s.centre,right)-rx) > screenX*far + .5*(Math.abs(dot(s.u,right))*s.w+Math.abs(dot(s.v,right))*s.h)+20 ||
            Math.abs(dot(s.centre,down)-vy) > screenY*far + .5*(Math.abs(dot(s.u,down))*s.w+Math.abs(dot(s.v,down))*s.h)+20;
        if (s.outside !== outside) {
          s.node.style.visibility = outside ? 'hidden' : '';
          s.outside = outside;
        }
        if (outside) continue;
        if (s.layer && extent > 50) {
          // Depth changes linearly across a planar material in local UV space.
          // Two smooth shoulders locate the focused band on the wall or floor.
          const low = depth - extent, span = 2*extent;
          const band = focus * .72;
          const angle = Math.atan2(du,-dv) / rad;
          const stops = [focus-band, focus, focus+band].map(d => (Math.round((d-low)*200/span)/2)+'%');
          const mask = 'linear-gradient('+Math.round(angle)+'deg,#000 '+stops[0]+',transparent '+stops[1]+',#000 '+stops[2]+')';
          if (mask !== s.previous) {
            s.layer.style.maskImage = mask;
            s.material.style.filter = 'blur(' + (Math.round(aperture*.74/s.scale*2)/2) + 'px)';
            s.previous = mask;
          }
          if (s.node.style.filter !== s.base) s.node.style.filter = s.base;
          if (s.layer.hidden) s.layer.hidden = false;
          continue;
        }
        if (s.layer && !s.layer.hidden) s.layer.hidden = true;
        // A circle of confusion projected back onto this surface in centimetres.
        // Quantise below a visible screen pixel and avoid rasterising distant tiny faces.
        const distance = Math.max(1, depth);
        const sigma = Math.min(5, .52*aperture*Math.abs(distance/focus-1), 6*distance/focal);
        if (s.clay) {
          // These adjoining triangles share one photograph. Filter the source
          // before applying the UV masks, so light cannot leak at their seams.
          const texels = sigma / s.scale;
          const mip = texels < 1.5 ? 0 : texels < 5.5 ? 3 : texels < 12 ? 8 : 16;
          if (s.previous !== mip) {
            s.node.style.backgroundImage = mip ? 'url("assets/clay-foot-mip-'+mip+'.webp")' : '';
            s.previous = mip;
          }
          continue;
        }
        const radius = sigma*focal/distance < .3 ? 0 : Math.round(sigma/s.scale*4)/4;
        if (s.previous === radius) continue;
        // Keep the current raster until its blur would differ visibly in the
        // viewport. Always resolve a sharp surface and the final parked view.
        if (blurTolerance && radius && typeof s.previous === 'number' && s.previous > 0 &&
            Math.abs(s.previous - radius) * s.scale * focal / distance < blurTolerance) continue;
        s.previous = radius;
        s.node.style.filter = radius ? (s.base ? s.base+' ' : '')+'blur('+radius+'px)' : s.base;
      }
    }
    return update;
  };
})();
