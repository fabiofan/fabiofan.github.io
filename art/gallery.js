(() => {
  'use strict';

  const viewport = document.getElementById('viewport');
  const world = document.getElementById('world');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const hashMatch = location.hash.match(/^#work-(\d+)$/);
  const firstWork = hashMatch ? Number(hashMatch[1]) - 1 : 0;
  const entranceWalk = !navigator.connection?.saveData && window.createGalleryEntrance?.(viewport, world);
  if (firstWork >= 0 && firstWork <= 1 && !reduced.matches) entranceWalk?.prepare(1 - firstWork);
  const works = [];
  const contactRims = [];
  const wallPictures = [];
  const wallX = window.galleryWallX;
  const cornerX = wallX[wallX.length - 1];
  const tableX = [113, 253, 393, 533, 673].map(offset => cornerX - offset);
  const rad = Math.PI / 180;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const smooth = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;

  function plane({className, x, y, z, w, h, rx = 0, ry = 0, rz = 0, pixels = 1}) {
    const el = document.createElement('div');
    el.className = 'gallery-plane ' + className;
    el.style.width = w * pixels + 'px';
    el.style.height = h * pixels + 'px';
    el.style.transform = 'translate3d(' + x + 'px,' + (-y) + 'px,' + z + 'px) rotateY(' +
      ry + 'deg) rotateX(' + rx + 'deg) rotateZ(' + rz + 'deg) scale(' + (1 / pixels) +
      ') translate(-50%,-50%)';
    world.append(el);
    return el;
  }

  function cuboid(kind, x, bottom, z, w, h, d, pixels = 1) {
    const y = bottom + h / 2;
    const face = (name, dimensions) => plane({className: kind + '-' + name, x, y, z, pixels, ...dimensions});
    face('front', {w, h, z: z + d / 2});
    face('back', {w, h, z: z - d / 2, ry: 180});
    face('right', {w: d, h, x: x + w / 2, ry: 90});
    face('left', {w: d, h, x: x - w / 2, ry: -90});
    return face('top', {w, h: d, y: bottom + h, rx: 90});
  }

  function artwork(medium, title, file, className, placement, original) {
    const src = 'assets/' + (file.includes('.') ? file : file + '.webp');
    const mount = plane({className: 'artwork ' + className, pixels: 7, ...placement});
    const image = new Image();
    image.alt = '';
    image.draggable = false;
    image.src = src;
    mount.append(image);
    works.push({medium, title, src, original});
    return image;
  }

  function mountLabel(work, index) {
    if (!work.labelPose) return;
    const pose = work.labelPose;
    const pixels = 12;
    const label = plane({className: 'exhibit-label', pixels, ...pose});
    if (work.wallCentre !== undefined) {
      window.lightGalleryWallLabel(label, work.wallCentre, pose, pixels);
    } else {
      const flat = pose.rx === 90;
      const lamp = flat
        ? deskLamps.reduce((nearest, light) =>
          !nearest || Math.abs(light.x - pose.x) < Math.abs(nearest.x - pose.x) ? light : nearest, null)
        : lightSources.find(light => light.key === String(index));
      if (lamp) {
        const dx = lamp.x - pose.x, dy = lamp.y - pose.y, dz = lamp.z - pose.z;
        const distance = Math.hypot(dx, dy, dz);
        const incidence = Math.max(0, (flat ? dy : dz) / distance);
        const tone = Math.round(147 + 52 * incidence * Math.min(1, (215 / distance) ** 2));
        label.style.setProperty('--paper-stock', 'rgb(' + (tone+5) + ' ' + tone + ' ' + (tone-8) + ')');
        if (flat) window.lightGalleryPrint(label, pose.x, pose.y, pose.z, 0, pose.w);
      }
    }
    label.dataset.workIndex = index;
    label.dataset.medium = work.medium;
    const copy = document.createElement('div');
    copy.className = 'label-copy';
    const title = document.createElement('strong');
    title.textContent = work.title;
    const credit = document.createElement('span');
    credit.textContent = '范文博 · ' + work.medium;
    copy.append(title, credit);
    if (work.size) {
      const size = document.createElement('span');
      size.textContent = work.size;
      copy.append(size);
    }
    const thumbnail = new Image();
    thumbnail.className = 'label-thumbnail';
    thumbnail.alt = '';
    thumbnail.draggable = false;
    thumbnail.src = work.thumbnail || work.src;
    label.append(copy, thumbnail);
    return label;
  }

  window.buildGalleryRoom(plane);
  window.buildGalleryArtist(plane);
  const lightSources = Array.from(world.querySelectorAll('.museum-lamp-lens'), lens => {
    const lensDepth = new DOMMatrixReadOnly(getComputedStyle(lens).transform).m43;
    const housing = new DOMMatrixReadOnly(getComputedStyle(lens.parentElement).transform);
    const position = new DOMPoint(0, 0, lensDepth).matrixTransform(housing);
    return {x: position.x, y: -position.y, z: position.z, key: lens.dataset.keyFor};
  });

  // Carry the photographed clay foot into depth. The lower silhouette is a curve on
  // the tabletop; it would float at the sides if displayed on a single upright plane.
  function clayFoot(photo, artX, top, lipZ, h, foot) {
    const nativeW = 672, nativeH = 850, split = 670;
    const unit = h / nativeH;
    const eye = [107, 143, -82];
    photo.style.clipPath = 'inset(0 0 ' + (100 * (1 - (split + 1) / nativeH)) + '% 0)';
    const flatX = u => artX + (u - nativeW / 2) * unit;
    const flatY = v => top + (nativeH - v) * unit - foot.inset;
    const seated = (u, v) => {
      const rise = Math.max(0, flatY(v) - top);
      const t = rise / (eye[1] - top - rise);
      return [flatX(u) + (flatX(u) - eye[0]) * t, -top, lipZ + (lipZ - eye[2]) * t];
    };
    // Each triangle samples the original WebP in source pixel coordinates. One
    // constant affine transform places it in the room, including at oblique angles.
    function facet(uv, xyz, side = false) {
      const [a,b,c] = uv, [p,q,r] = xyz;
      const du = b[0]-a[0], dv = b[1]-a[1], eu = c[0]-a[0], ev = c[1]-a[1];
      const determinant = du*ev - dv*eu;
      if (Math.abs(determinant) < .001) return;
      const minU = Math.min(a[0], b[0], c[0])-1, minV = Math.min(a[1], b[1], c[1])-1;
      const el = document.createElement('div');
      el.className = 'gallery-plane clay-facet' + (side ? ' clay-return' : '');
      el.style.width = Math.max(a[0], b[0], c[0]) - minU + 1 + 'px';
      el.style.height = Math.max(a[1], b[1], c[1]) - minV + 1 + 'px';
      el.style.setProperty('--clay-uv', -minU + 'px ' + -minV + 'px');
      el.style.setProperty('--clay-fill', -(minU+150/.45) + 'px ' + -(minV+716/.34-split) + 'px');
      const xAxis = p.map((v,k) => ((q[k]-v)*ev - (r[k]-v)*dv) / determinant);
      const yAxis = p.map((v,k) => ((r[k]-v)*du - (q[k]-v)*eu) / determinant);
      const origin = p.map((v,k) => v + (minU-a[0])*xAxis[k] + (minV-a[1])*yAxis[k]);
      const normal = [xAxis[1]*yAxis[2]-xAxis[2]*yAxis[1], xAxis[2]*yAxis[0]-xAxis[0]*yAxis[2],
        xAxis[0]*yAxis[1]-xAxis[1]*yAxis[0]];
      el.style.transform = 'matrix3d(' + [...xAxis,0,...yAxis,0,...normal,0,...origin,1].join(',') + ')';
      // A subpixel overlap prevents independent CSS masks from exposing diagonal seams.
      const mu = (a[0]+b[0]+c[0])/3, mv = (a[1]+b[1]+c[1])/3;
      el.style.clipPath = 'polygon(' + uv.map(([u,v]) =>
        (u-minU + .9*Math.sign(u-mu)) + 'px ' + (v-minV + .9*Math.sign(v-mv)) + 'px').join(',') + ')';
      world.append(el);
    }
    function quad(uv, xyz, side) {
      for (const indices of [[0,1,2],[0,2,3]]) {
        facet(indices.map(i => uv[i]), indices.map(i => xyz[i]), side);
      }
    }
    // Four measured horizontal sections enclose the mud foot. A ring tapers to
    // zero depth at the joint with the original photograph, so the upper body
    // never separates. The final ring follows the measured footprint on the table.
    const angles = [-90,-67,-42,-15,15,42,67,90,120,150,180,210,240,270];
    const sections = [[split,184,565,0], [685,162,548,2.1], [696,102,538,5], [742,77,499,9.8],
      [781,81,466,11.5], [null,84,448,11.8]];
    function lowerV(u) {
      const end = foot.rim.findIndex(([col]) => col >= u - .001);
      if (end < 1) return nativeH - foot.rim[end < 0 ? foot.rim.length-1 : 0][1];
      const [ua, va] = foot.rim[end-1], [ub, vb] = foot.rim[end];
      return nativeH - lerp(va, vb, (u-ua)/(ub-ua));
    }
    const rings = sections.map(([row,left,right,radius], ringIndex) => angles.map(angle => {
      const u = (left+right)/2 + (right-left)*Math.sin(angle*rad)/2;
      const v = row ?? lowerV(u);
      const cosine = Math.cos(angle*rad);
      let zz = lipZ - radius*(1-cosine);
      const frontContact = seated(u,v);
      if (row === null) {
        zz = cosine >= 0 ? frontContact[2] : Math.min(frontContact[2], zz - .7);
      }
      const scale = (zz-eye[2])/(lipZ-eye[2]);
      const xx = eye[0] + (flatX(u)-eye[0])*scale;
      const yy = row === null ? top + .035 : Math.max(top+.06, eye[1]+(flatY(v)-eye[1])*scale);
      // The reverse is never visible in the source photo. Texture this small support
      // return with a continuous opaque swatch from inside the photographed clay.
      const returnU = 220 + (270-angle) * .96;
      return {uv:[u,v], backUV:[returnU, 690 + 102 * ringIndex / (sections.length-1)], xyz:[xx,-yy,zz]};
    }));
    for (let r=1; r<rings.length; r++) {
      for (let j=1; j<angles.length; j++) {
        const patch=[rings[r-1][j-1],rings[r-1][j],rings[r][j],rings[r][j-1]];
        const rear = angles[j]>90;
        quad(patch.map(p=>rear ? p.backUV : p.uv),patch.map(p=>p.xyz),rear);
      }
    }
    return foot.rim.map(([u,v]) => seated(u, nativeH-v));
  }
  [
    {title: '泥塑女人体', x: 0, z: 0, h: 185, pedestal: 18, width: 66, depth: 51, ratio: 177 / 679,
      foot: {depth: 34, inset: 1.35, edge: 1.6, sourceH: 679,
        rim: [[4,25],[12,19],[32,12],[46,7],[65,4],[89,4],[125,7],[143,11],[156,17],[172,28]]}},
    {title: '泥塑男人体局部', x: 125, z: -296, h: 78, pedestal: 98, width: 72, depth: 59, ratio: 672 / 850,
      foot: {depth: 20.2, inset: .55, edge: 1.35, sourceH: 850,
        rim: [[84,44],[102,39],[121,37],[145,40],[170,33],[198,26],[225,26],[250,16],
          [273,11],[315,6],[363,6],[390,8],[410,12],[427,17],[436,34],[448,39]]}},
    {title: '泥塑头像', x: 228, z: -611, h: 42, pedestal: 124, width: 36, depth: 28, ratio: 464 / 1076,
      foot: {depth: 3.7, inset: .30, edge: .6, sourceH: 1076,
        rim: [[193,28],[199,15],[207,11],[246,11],[268,8],[289,6],[303,10],[305,13]]}}
  ].forEach(({title, x, z, h, pedestal, width, depth, ratio, foot}, i) => {
    const artX = x + [0, 6, -.65][i];
    const top = pedestal + (i === 2 ? 5 : 0);
    const supportWidth = i === 2 ? 32 : width;
    const supportDepth = i === 2 ? 24 : depth;
    const start = world.children.length;
    cuboid('stone', x, 0, z, width, pedestal, depth);
    if (i === 2) {
      plane({className: 'mount-underedge', x, y: pedestal + .03, z,
        w: supportWidth + .7, h: supportDepth + .7, rx: 90, pixels: 4});
      cuboid('mount-slab', x, pedestal, z, supportWidth, 5, supportDepth);
    }
    // The source photograph shows the front lip of each support. Its footprint extends
    // back into the room. The lowest opaque pixels sit inside the stone at the lip.
    const lipZ = z + foot.depth * .4;
    if (i === 2) {
      // The photographed square post supplies its visible front. These returns
      // continue behind those pixels and meet the solid five-centimetre slab.
      cuboid('mount-pin', artX + .72, top, lipZ - 2.11, 4.12, 7.96, 4.1);
    }
    // Compress the actual outline along the track light's direction on the stone.
    // Its mask is clipped at the slab edge, even as the camera passes this pedestal.
    const cast = plane({className: 'object-contact-cast', x, y: top + .04, z,
      w: supportWidth, h: supportDepth, rx: 90, pixels: 4});
    const penumbra = document.createElement('div');
    penumbra.className = 'stone-penumbra';
    const silhouette = new Image();
    silhouette.alt = '';
    silhouette.src = 'assets/sculpture-' + (i + 1) + '.webp';
    silhouette.style.width = 100 * h * ratio / supportWidth + '%';
    silhouette.style.height = 100 * h / supportDepth + '%';
    silhouette.style.left = 50 + 100 * (artX - x - h * ratio / 2) / supportWidth + '%';
    silhouette.style.bottom = 50 - 100 * (lipZ - z) / supportDepth + '%';
    const distance = lamp => Math.hypot(lamp.x - artX, lamp.z - lipZ);
    const lamp = lightSources.find(source => source.key === String(i)) || lightSources.reduce((nearest, source) =>
      !nearest || distance(source) < distance(nearest) ? source : nearest, null);
    const shadowReach = lamp ? pedestal / (lamp.y - pedestal) : 0;
    const dx = lamp ? (x-lamp.x)*shadowReach : 0;
    const dz = lamp ? (z-lamp.z)*shadowReach : 0;
    plane({className: 'stone-shadow', x: x+dx*.43, y: .5, z: z+dz*.43,
      w: width*1.45 + Math.abs(dx), h: depth*1.5 + Math.abs(dz), rx: 90});
    if (lamp) {
      const lightHeight = lamp.y - top;
      silhouette.style.transform = 'matrix(1,0,' + (lamp.x - artX) / lightHeight + ',' +
        (lamp.z - lipZ) / lightHeight + ',0,0)';
      penumbra.append(silhouette);
      cast.append(penumbra);
    }
    const contact = plane({className: 'object-contact', x, y: top + .12, z,
      w: supportWidth, h: supportDepth, rx: 90, pixels: 4});
    const strip = document.createElement('div');
    strip.className = 'stone-rim';
    contact.style.filter = 'blur(' + foot.edge * 1.8 + 'px) drop-shadow(0 0 ' + foot.edge * 4 + 'px #191410b8)';
    contact.append(strip);
    // Samples follow the opaque lower edge of the photographed base, in source pixels.
    // Project that lip onto the stone from the moving eye so its fine crevice shadow
    // stays attached to every ridge, including the uneven bottom of the torso.
    const unit = h / foot.sourceH;
    const edge = foot.rim.map(([u, v]) => [artX - h * ratio / 2 + u * unit, Math.max(0, v * unit - foot.inset)]);
    let clayContacts;
    contactRims.push((eyeX, eyeY, eyeZ) => {
      const distance = Math.max(1, Math.hypot(eyeX - x, eyeZ - lipZ));
      const dx = (eyeX - x) / distance, dz = (eyeZ - lipZ) / distance;
      const outer = [], inner = [];
      for (const [index, [edgeX, aboveTop]] of edge.entries()) {
        const t = aboveTop / Math.max(1, eyeY - top - aboveTop);
        const contactX = (clayContacts ? clayContacts[index][0] : edgeX + (edgeX - eyeX) * t) - x + supportWidth / 2;
        const contactZ = (clayContacts ? clayContacts[index][2] : lipZ + (lipZ - eyeZ) * t) - z + supportDepth / 2;
        for (const [list, offset] of [[outer, foot.edge], [inner, -3 * foot.edge]]) {
          list.push((4 * (contactX + dx * offset)).toFixed(1) + 'px ' +
            (4 * (contactZ + dz * offset)).toFixed(1) + 'px');
        }
      }
      strip.style.clipPath = 'polygon(' + outer.concat(inner.reverse()).join(',') + ')';
    });
    const img = artwork('雕塑', title, 'sculpture-' + (i + 1), 'sculpture',
      {x: artX, y: top + h / 2 - foot.inset, z: lipZ, w: h * ratio, h},
      'assets/sculpture-' + (i + 1) + '-original.jpg');
    const labelWidth = Math.min(12, width - 6);
    works[works.length - 1].labelPose = {
      x: x + width / 2 - labelWidth / 2 - 3, y: Math.max(pedestal / 2, pedestal - 14),
      z: z + depth / 2 + .08, w: labelWidth, h: 5.7
    };
    if (i === 1) clayContacts = clayFoot(img, artX, top, lipZ, h, foot);
    const normals = {front:[0,0,1], back:[0,0,-1], left:[-1,0,0], right:[1,0,0], top:[0,1,0]};
    Array.from(world.children).slice(start).forEach(el => {
      el.dataset.sculpturePart = String(i);
      const face = el.className.match(/\bstone-(front|back|left|right|top)\b/);
      if (!face || !lamp) return;
      const [nx,ny,nz] = normals[face[1]];
      const lx = lamp.x - x - nx*width/2;
      const ly = lamp.y - pedestal*(1+ny)/2;
      const lz = lamp.z - z - nz*depth/2;
      const incidence = Math.max(0, (nx*lx + ny*ly + nz*lz)/Math.hypot(lx,ly,lz));
      const value = Math.round(47 + 65*incidence);
      el.style.setProperty('--stone-face', 'rgb(' + (value+4) + ' ' + (value+1) + ' ' + (value-2) + ')');
    });
  });

  // The label records the original dimensions. Photo coverage can be narrower or
  // wider. The photograph's native aspect ratio determines the visible aperture.
  const firstWallIndex = works.length;
  const framing = {
    '素描': {mat: 3.8, bottom: 5.0, moulding: 3.1},
    '水彩': {mat: 2.5, bottom: 3.2, moulding: 2.25},
    '油画': {mat: 0, bottom: 0, moulding: 8.5}
  };
  // pixelHeight is the measured painted aperture when a photographed frame is
  // present. Keep that original frame and artwork together, at one uniform scale.
  [
    {medium: '素描', title: '背身人体', widthCm: 70, heightCm: 100, file: 'drawing-1', width: 917, height: 1700},
    {medium: '素描', title: '正面人体', widthCm: 70, heightCm: 100, file: 'drawing-2', width: 755, height: 1700},
    {medium: '油画', title: '青花瓷', widthCm: 30, heightCm: 40, file: 'oil-1-framed', width: 1061, height: 1403,
      pixelHeight: 952, original: 'assets/oil-1.webp', thumbnail: 'assets/oil-1-label.jpg'},
    {medium: '油画', title: '核桃', widthCm: 30, heightCm: 30, file: 'oil-2', width: 1035, height: 1059,
      pixelHeight: 601, thumbnail: 'assets/oil-2-label.jpg'},
    {medium: '油画', title: '静物', widthCm: 40, heightCm: 30, file: 'oil-3-original.jpg', width: 1690, height: 1279,
      thumbnail: 'assets/oil-3-label.jpg'},
    {medium: '油画', title: '瓷', widthCm: 30, heightCm: 40, file: 'oil-4-core', width: 900, height: 1200,
      original: 'assets/oil-4-original.jpg', thumbnail: 'assets/oil-4-label.jpg'},
    {medium: '油画', title: 'Coca Cola', widthCm: 40, heightCm: 30, file: 'oil-5-original.jpg', width: 1280, height: 960,
      thumbnail: 'assets/oil-5-label.jpg'},
    {medium: '水彩', title: '双塔街景', widthCm: 30, heightCm: 40, file: 'watercolor-1', width: 1164, height: 1700},
    {medium: '水彩', title: '树影街道', widthCm: 30, heightCm: 40, file: 'watercolor-2', width: 1180, height: 1700}
  ].forEach(({medium, title, widthCm, heightCm, file, width, height, pixelHeight, original, thumbnail}, i) => {
    const {mat, bottom} = framing[medium];
    const moulding = pixelHeight ? 0 : framing[medium].moulding;
    const oil = medium === '油画';
    const newOilFrame = oil && !pixelHeight;
    const cmPerPixel = heightCm / (pixelHeight || height);
    const w = newOilFrame ? widthCm : width * cmPerPixel;
    const h = height * cmPerPixel;
    const x = wallX[i], y = 147;
    const depth = newOilFrame ? 5.4 : oil ? 3.7 : 2.5;
    const frontZ = -1060 + depth;
    const frameClass = newOilFrame ? 'classical-oil' : oil ? 'framed-oil' : 'mounted-paper';
    const image = artwork(medium, title, file, 'wall-work ' + frameClass,
      {x, y, z: frontZ, w, h}, original);
    const mount = image.parentElement;
    const outerWidth = w + 2 * (mat + moulding);
    const outerHeight = h + mat + bottom + 2 * moulding;
    const frameY = y - (bottom - mat) / 2;
    const sideZ = frontZ - depth / 2;
    for (const sign of [-1, 1]) {
      plane({className: 'wall-frame-side', x: x + sign * outerWidth / 2, y: frameY, z: sideZ,
        w: depth, h: outerHeight, ry: sign * 90});
      plane({className: 'wall-frame-cap', x, y: frameY + sign * outerHeight / 2, z: sideZ,
        w: outerWidth, h: depth, rx: sign * 90});
    }
    // The paper's single bevel begins immediately outside the photo rectangle.
    mount.style.setProperty('--mat', mat * 7 + 'px');
    mount.style.setProperty('--lower-mat', bottom * 7 + 'px');
    mount.style.setProperty('--moulding', moulding * 7 + 'px');
    mount.dataset.outerWidth = outerWidth.toFixed(2);
    mount.dataset.outerHeight = outerHeight.toFixed(2);
    // Catalogue sizes use short side × long side regardless of hanging orientation.
    const size = Math.min(widthCm, heightCm) + ' × ' + Math.max(widthCm, heightCm) + ' cm';
    Object.assign(works[works.length - 1], {widthCm, heightCm, size, thumbnail});
    works[works.length - 1].wallCentre = x;
    const labelWidth = clamp(outerWidth * .20, 8.8, 12);
    const labelHeight = labelWidth * .59;
    works[works.length - 1].labelPose = {
      x: x + outerWidth / 2 + 3.4 + labelWidth / 2,
      y: Math.max(100, frameY - outerHeight / 2) + labelHeight / 2,
      z: -1059.66, w: labelWidth, h: labelHeight
    };
    wallPictures.push(image);
  });

  const firstTableIndex = works.length;
  const tableTurn = firstTableIndex - 1 + .29;
  const tableCentre = cornerX - 392;
  const tableSurface = cuboid('table', tableCentre, 74, -938, 730, 6, 124, 4);
  window.installGalleryTableLight(tableSurface, {x: tableCentre, y: 80, z: -938, w: 730, d: 124});
  // The long slab bears on two recessed longitudinal rails between its trestles.
  [-978, -898].forEach(z => cuboid('table-rail', tableCentre, 66, z, 682, 8, 4));
  [728, 415, 67].forEach(offset => {
    cuboid('table-leg', cornerX - offset, 0, -938, 6, 74, 94);
  });
  const caseWidth = 128, caseDepth = 96, caseZ = -938;
  const trayY = 81.25, lidY = 90.1, lidThickness = .45;
  const sheetWidths = [104, 104, 101, 98, 111];
  const paperY = trayY + .12, paperZ = -946.5;
  const deskLamps = lightSources.filter(light =>
    light.x < tableX[0] + caseWidth / 2 && light.x > tableX.at(-1) - caseWidth / 2 && light.z > caseZ);
  const glassReflections = [];
  [
    ['红楼梦绘本扉页', 2050 / 1271], ['红楼梦绘本内页', 1926 / 1196], ['红楼梦动画电影角色概念草图', 1752 / 1152],
    ['红楼梦动画电影角色概念草图', 1656 / 1160], ['红楼梦动画电影角色设定图', 2050 / 861]
  ].forEach(([title, ratio], i) => {
    const w = sheetWidths[i];
    const x = tableX[i];
    // The closed cover seats on the tray. The original and its label sit in the
    // same recessed bed, with clear air between the paper and the glass lid.
    plane({className: 'vitrine-contact', x, y: 80.025, z: caseZ,
      w: caseWidth + .9, h: caseDepth + .9, rx: 90, pixels: 4});
    cuboid('vitrine-base', x, 80.06, caseZ, caseWidth, trayY - 80.06, caseDepth, 4);
    const image = artwork('插画', title, 'illustration-' + (i + 1), 'table-sheet',
      {x, y: paperY, z: paperZ, w, h: w / ratio, rx: 90});
    window.lightGalleryPrint(image.parentElement, x, paperY, paperZ, 0, w);
    works[works.length - 1].labelPose = {x: x + 48, y: 81.48, z: -899, w: 18, h: 5.7, rx: 90};
    const glassW = caseWidth - .8, glassD = caseDepth - .8;
    cuboid('vitrine-pane', x, trayY + .03, caseZ, glassW, lidY - lidThickness - trayY - .03, glassD, 4);
    const lid = cuboid('vitrine-lid', x, lidY - lidThickness, caseZ, glassW, lidThickness, glassD, 4);
    const reflections = deskLamps.map(light => {
      const glint = document.createElement('span');
      glint.className = 'vitrine-lamp';
      lid.append(glint);
      return {light, glint};
    });
    glassReflections.push({x, reflections});
  });
  const updateWoodLight = window.updateGalleryTableLight;
  window.updateGalleryTableLight = (eyeX, eyeY, eyeZ) => {
    updateWoodLight(eyeX, eyeY, eyeZ);
    if (eyeY <= lidY) return;
    for (const {x, reflections} of glassReflections) {
      if (Math.abs(eyeX - x) > 300) continue;
      for (const {light, glint} of reflections) {
        // Intersect the sightline to the lamp's mirror image with this pane.
        const t = (eyeY - lidY) / (eyeY + light.y - 2 * lidY);
        const px = eyeX + (light.x - eyeX) * t - x + (caseWidth - .8) / 2;
        const pz = eyeZ + (light.z - eyeZ) * t - caseZ + (caseDepth - .8) / 2;
        glint.style.transform = 'translate3d(' + (px * 4).toFixed(1) + 'px,' +
          (pz * 4).toFixed(1) + 'px,0) translate(-50%,-50%)';
      }
    }
  };

  const labels = works.map(mountLabel);

  function sight(x, y, z, tx, ty, tz) {
    const horizontal = Math.hypot(tx - x, tz - z);
    return [x, y, z, Math.atan2(tx - x, z - tz) / rad, Math.atan2(ty - y, horizontal) / rad, Math.hypot(horizontal, ty - y)];
  }

  let stations = [];
  let focal = 0;
  let readingFocal = 0;
  let previousFocal = 0;
  let width = 0, height = 0;
  function layout() {
    stopCameraAnimation();
    width = viewport.clientWidth;
    height = viewport.clientHeight;
    const aspect = width / height;
    const lens = aspect < .88 ? .88 : 1.13;
    focal = viewport.clientHeight * lens;
    entranceWalk?.setFocal(entranceFocal());
    const readingLens = Math.min(lens, .84 * aspect * 184 / caseWidth);
    readingFocal = viewport.clientHeight * readingLens;
    // A visitor passes each plinth on the aisle side. The eyes lead the shoulders on a turn.
    stations = [
      [0, sight(68, 130, 327, 48, 116, 0)],
      [.43, sight(105, 134, 161, 131, 137, -296)],
      [1, sight(107, 143, -82, 131, 137, -296)],
      [1.6, sight(199, 147, -219, 213, 149, -537)],
      [2, sight(241, 152, -460, 229, 145, -611)],
      [2.65, sight(77, 146, -652, 67, 148, -1057)]
    ];
    wallX.forEach((x, i) => {
      // Give each mounted work and the gallery lamp overhead their own viewing margin.
      // Very narrow screens need more standing distance to see the full white mat.
      const mount = wallPictures[i].parentElement;
      const outerWidth = Number(mount.dataset.outerWidth);
      const workIndex = firstWallIndex + i;
      const label = works[workIndex].labelPose;
      const atCorner = workIndex === firstTableIndex - 1;
      const standOff = atCorner ? 226 : works[workIndex].medium === '素描' ? 230 : 204;
      const rightEdge = label.x + label.w / 2 - x;
      const distance = Math.max(standOff * (aspect < .88 ? .92 : 1),
        (outerWidth / 2 + rightEdge) * lens / (.89 * aspect));
      const centre = x + Math.max(0, rightEdge - distance * aspect / lens * .445);
      stations.push([workIndex, sight(centre - (atCorner ? 8 : 0), atCorner ? 144 : 148, distance - 1057, centre, 153, -1057)]);
    });
    // The corner of the table is seen from the watercolour. Turn at that same spot, then lean in.
    const lastWall = stations[stations.length - 1][1];
    stations.push([tableTurn, sight(cornerX - 8, 147, lastWall[2] - 3, tableX[0] + 9, 90, -949)]);
    tableX.forEach((x, i) => {
      const gap = Math.max(138, caseWidth * readingLens / (.82 * aspect));
      stations.push([firstTableIndex + i, sight(x, paperY + gap, -913, x, paperY, caseZ)]);
    });
    render();
  }

  const last = works.length - 1;
  let position = clamp(firstWork, 0, last);
  let destination = position;
  let motion = null;
  let frame = 0;

  // Piecewise cubic interpolation with limited derivatives keeps camera positions continuous
  // and prevents overshooting a wall or reversing through a stationary turning point.
  function tangent(i, axis) {
    // The time curve already eases away from the first stop. Give the path
    // an initial direction so the visitor steps sideways as soon as it moves.
    if (i === 0) return (stations[1][1][axis] - stations[0][1][axis]) / stations[1][0];
    if (i === stations.length - 1) return 0;
    const [a, p] = stations[i - 1], [b, q] = stations[i], [c, r] = stations[i + 1];
    const left = (q[axis] - p[axis]) / (b - a);
    const right = (r[axis] - q[axis]) / (c - b);
    if (left * right <= 0) return 0;
    return 2 * left * right / (left + right);
  }
  function camera(at) {
    const endIndex = stations.findIndex(s => s[0] >= at);
    if (endIndex <= 0) return stations[0][1];
    const [a, p] = stations[endIndex - 1], [b, q] = stations[endIndex];
    const t = (at - a) / (b - a), t2 = t * t, t3 = t2 * t;
    const pose = p.map((v, axis) => lerp(v, q[axis], smooth(t)) +
      (b - a) * ((t3 - 2 * t2 + t) * tangent(endIndex - 1, axis) +
        (t3 - t2) * tangent(endIndex, axis)));
    if (at < 1) {
      // Rack focus in optical power while tracking both sculptures as the eye
      // advances. Once the standing figure leaves, focus follows the torso.
      const [x, y, z] = pose;
      const near = Math.hypot(x - 48, y - 116, z);
      const far = Math.hypot(x - 131, y - 137, z + 296);
      const pull = smooth(clamp((at - .04) / .48, 0, 1));
      pose[5] = 1 / lerp(1 / near, 1 / far, pull);
    }
    return pose;
  }

  let lastCaption = -1;
  const updateLens = window.createGalleryLens(world);
  function entranceFocal() {
    // Extremely wide windows need a longer lens to fit the sampled field.
    return Math.max(focal, width * (.88 * 1024 / 2304));
  }
  function focalAt(at) {
    const walkingFocal = lerp(entranceFocal(), focal, smooth(clamp(at - 1, 0, 1)));
    return Math.round(lerp(walkingFocal, readingFocal, smooth(clamp((at - tableTurn) / (firstTableIndex - tableTurn), 0, 1))) * 10) / 10;
  }
  function cameraTransform([x, y, z, yaw, pitch], distance) {
    return 'translateZ(' + distance + 'px) rotateX(' + pitch + 'deg) rotateY(' + yaw +
      'deg) translate3d(' + (-x) + 'px,' + y + 'px,' + (-z) + 'px)';
  }
  let cameraAnimations = [];
  function stopCameraAnimation() {
    cameraAnimations.forEach(animation => animation.cancel());
    cameraAnimations = [];
  }
  // Give the compositor the complete camera path. Texture and shadow updates
  // can then run at a lower rate without slowing down the visitor's movement.
  function startCameraAnimation(from, to, duration) {
    const transforms = [], lenses = [];
    const steps = Math.ceil(duration / 28);
    for (let step = 0; step <= steps; step++) {
      const offset = step / steps;
      const at = lerp(from, to, smooth(offset)), distance = focalAt(at);
      transforms.push({offset, transform: cameraTransform(camera(at), distance)});
      lenses.push({offset, perspective: distance + 'px'});
    }
    previousFocal = focalAt(from);
    viewport.style.perspective = previousFocal + 'px';
    const options = {duration, fill: 'both'};
    cameraAnimations.push(world.animate(transforms, options));
    if (lenses.some(frame => frame.perspective !== lenses[0].perspective)) {
      cameraAnimations.push(viewport.animate(lenses, options));
    }
    for (const animation of cameraAnimations) animation.startTime = motion.time;
  }
  function render() {
    const pose = camera(position);
    const [x, y, z, yaw, pitch, focusDistance] = pose;
    const cameraFocal = focalAt(position);
    if (!cameraAnimations.length) {
      if (cameraFocal !== previousFocal) {
        viewport.style.perspective = cameraFocal + 'px';
        previousFocal = cameraFocal;
      }
      world.style.transform = cameraTransform(pose, cameraFocal);
    }
    if (position < 3) contactRims.forEach(update => update(x, y, z));
    window.updateGalleryTableLight?.(x, y, z);
    // The lens stops down gently as the visitor approaches the flat works.
    const aperture = lerp(2.35, .95, smooth(clamp(position - 2, 0, 1)));
    const passingFirst = motion && position !== destination && position > 0 && position < 1;
    updateLens(x, y, z, yaw, pitch, focusDistance, aperture, cameraFocal, width, height, passingFirst ? .35 : 0);
    updateCaption();
  }
  const previousButton = document.getElementById('previous-work');
  const nextButton = document.getElementById('next-work');
  function updateDirections() {
    previousButton.disabled = destination === 0;
    nextButton.disabled = destination === last;
  }
  function updateCaption() {
    const nearest = clamp(Math.round(position), 0, last);
    if (nearest !== lastCaption) {
      window.GalleryUI.update(nearest, position);
      updateDirections();
      lastCaption = nearest;
    }
  }
  function animate(now) {
    if (!motion) return;
    const t = clamp((now - motion.time) / motion.duration, 0, 1);
    position = t >= 1 ? destination : lerp(motion.from, destination, smooth(t));
    if (t >= 1) stopCameraAnimation();
    if (!cameraAnimations.length || now - motion.lastLight >= 34) {
      render();
      motion.lastLight = now;
    }
    if (t < 1) frame = requestAnimationFrame(animate);
    else {
      motion = null;
      frame = 0;
    }
  }
  function goTo(i, immediate = false, useFilm = true) {
    if (!Number.isFinite(i)) return;
    const target = clamp(Math.round(i), 0, last);
    if (motion && target === destination && !immediate) return;
    if (motion && !motion.film) {
      const elapsed = clamp((performance.now() - motion.time) / motion.duration, 0, 1);
      position = lerp(motion.from, destination, smooth(elapsed));
    }
    destination = target;
    updateDirections();
    const leavingFilm = motion?.film;
    const filmPass = entranceWalk && useFilm && !reduced.matches && !immediate &&
      position >= 0 && position <= 1 && destination <= 1 && Math.abs(destination - position) > .001;
    entranceWalk?.cancel(!!filmPass);
    cancelAnimationFrame(frame);
    stopCameraAnimation();
    document.documentElement.classList.add('has-navigated');
    if (reduced.matches || immediate === true || Math.abs(destination - position) < .001) {
      position = destination;
      motion = null;
      render();
      return;
    }
    if (filmPass) {
      motion = {film: true};
      const started = entranceWalk.play(position, destination,
        at => {position = at; updateCaption();},
        () => {position = destination; motion = null; render();},
        at => {position = at; motion = null; render(); goTo(destination, false, false);});
      if (started) return;
      entranceWalk.cancel();
    }
    if (destination <= 1) entranceWalk?.prepare(1 - destination);
    if (leavingFilm) {
      motion = null;
      render();
    }
    const distance = Math.abs(destination - position);
    // Directory jumps traverse the same path. Individual steps leave time to follow the focus.
    const corner = Math.min(position, destination) < firstTableIndex && Math.max(position, destination) > firstTableIndex - 1;
    const entrance = Math.max(0, Math.min(1, Math.max(position, destination)) - Math.min(position, destination));
    // This first walk covers four metres. Give the long foreground pass time
    // in both directions, including when a directory jump crosses the aisle.
    motion = {from: position, time: performance.now(), lastLight: -Infinity,
      duration: Math.min(7200, (corner ? 1800 : 1360) * Math.pow(distance, .69) + 940 * entrance)};
    if (world.animate) startCameraAnimation(position, destination, motion.duration);
    frame = requestAnimationFrame(animate);
  }
  const next = () => goTo(destination + 1);
  const previous = () => goTo(destination - 1);
  const dialogOpen = () => !!document.querySelector('dialog[open]');

  let wheelSum = 0, wheelTime = 0, wheelDirection = 0, stepped = false, lastMagnitude = 0;
  window.addEventListener('wheel', event => {
    if (dialogOpen() || event.ctrlKey) return;
    event.preventDefault();
    const raw = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    const delta = raw * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1);
    const now = performance.now(), sign = Math.sign(delta), abs = Math.abs(delta);
    if (!sign) return;
    const discrete = Number.isInteger(abs) && abs >= 40 && now - wheelTime > 100;
    if (now - wheelTime > 175 || sign !== wheelDirection || discrete ||
        (now - wheelTime > 45 && abs > 12 && abs > lastMagnitude * 2.8)) {
      wheelSum = 0;
      stepped = false;
    }
    wheelSum += delta;
    if (!stepped && Math.abs(wheelSum) >= 18) {
      sign > 0 ? next() : previous();
      stepped = true;
    }
    wheelTime = now; wheelDirection = sign; lastMagnitude = abs;
  }, {passive: false});

  window.addEventListener('keydown', e => {
    if (dialogOpen() || e.altKey || e.metaKey || e.ctrlKey || e.repeat) return;
    if (e.key === ' ' && e.target.closest('button, a, input')) return;
    if (['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next(); }
    else if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); previous(); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); goTo(e.key === 'Home' ? 0 : last); }
  });

  let touchStart = null, suppressClickUntil = 0;
  viewport.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    touchStart = [e.clientX, e.clientY, e.pointerId];
    viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener('pointercancel', () => {touchStart = null;});
  viewport.addEventListener('pointerup', e => {
    if (!touchStart || e.pointerId !== touchStart[2]) return;
    const dx = touchStart[0] - e.clientX, dy = touchStart[1] - e.clientY;
    touchStart = null;
    const travel = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
    if (Math.abs(travel) >= 30) {
      travel > 0 ? next() : previous();
      suppressClickUntil = performance.now() + 500;
    }
  });
  viewport.addEventListener('click', event => {
    if (performance.now() < suppressClickUntil) return;
    // Touch pointer capture can retarget the tap to the viewport itself.
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    if (hit?.closest('.artist-wall')) {
      window.showGalleryArtist();
      return;
    }
    let label = hit?.closest('.exhibit-label');
    if (!label && !motion) {
      // Some compositors return the viewport for a visible 3-D object behind
      // the plane of the screen. Check the projected cards on this display.
      const current = Math.round(position);
      label = labels.find((card, index) => {
        if (!card || card.style.visibility === 'hidden') return false;
        const sameDisplay = current === index || (current >= firstTableIndex && index >= firstTableIndex) ||
          (current >= firstWallIndex && current < firstTableIndex && index >= firstWallIndex && index < firstTableIndex);
        if (!sameDisplay) return false;
        const r = card.getBoundingClientRect();
        const padX = current === index ? Math.max(0, (44 - r.width) / 2) : 0;
        const padY = current === index ? Math.max(0, (44 - r.height) / 2) : 0;
        return event.clientX >= r.left - padX && event.clientX <= r.right + padX &&
          event.clientY >= r.top - padY && event.clientY <= r.bottom + padY;
      });
    }
    if (label) window.GalleryUI.openOriginal(Number(label.dataset.workIndex));
    else next();
  });
  window.addEventListener('hashchange', () => {
    const match = location.hash.match(/^#work-(\d+)$/);
    if (match) goTo(Number(match[1]) - 1);
  });
  reduced.addEventListener('change', ({matches}) => {
    if (matches && motion) goTo(destination, true);
  });
  window.GalleryUI.init(works, {goTo, next, previous});
  window.addEventListener('resize', layout);
  layout();
})();
