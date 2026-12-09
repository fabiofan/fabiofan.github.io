(() => {
  "use strict";

  // One centimetre in the room is one unit on the host's camera rig.
  const west = -2500;
  const east = 700;
  const far = -1060;
  const near = 870;
  const ceiling = 355;
  const width = east - west;
  const depth = near - far;
  const pictureCentres = Object.freeze([65, -82, -223, -334, -445, -556, -667, -778, -883]);
  const lastPictureX = pictureCentres[pictureCentres.length - 1];
  window.galleryWallX = pictureCentres;

  // The primary lamps reproduce the directions in the three source photographs.
  // Auxiliary lamps give a much weaker rim, so they do not reverse a cast shadow.
  const spotlights = [
    {keyFor: 0, x: -78, z: 101, target: [0, 137, 0], spread: 16, rgb: [255, 246, 227]},
    {x: -78, z: -255, target: [0, 159, 0], rgb: [167, 146, 122]},
    {keyFor: 1, x: 285, z: -189, target: [125, 141, -296], spread: 14, rgb: [248, 245, 237]},
    {x: -78, z: -581, target: [125, 145, -296], rgb: [155, 149, 144]},
    {keyFor: 2, x: 285, z: -500, target: [228, 151, -611], spread: 10.5, rgb: [230, 240, 250]},
    {x: -78, z: -806, target: [228, 153, -611], rgb: [210, 160, 114]},
    {x: 285, z: -915, target: [294, 170, -1058], rgb: [213, 188, 159]}
  ];
  const readingLights = [171, 401, 645].map(offset => {
    const x = lastPictureX - offset;
    return {x, z: -854, target: [x - 8, 80, -938], rgb: [248, 222, 189]};
  });

  function floorWash(x, z, radiusX, radiusZ, color) {
    return `radial-gradient(ellipse ${radiusX}px ${radiusZ}px at ${x - west}px ${z - far}px, ${color}, transparent 100%)`;
  }

  function wallWash(x, y, radiusX, radiusY, color) {
    return `radial-gradient(ellipse ${radiusX}px ${radiusY}px at ${x - west}px ${ceiling - y}px, ${color}, transparent 100%)`;
  }

  function trackSpot(plane, spot) {
    const {x, z, target: [targetX, targetY, targetZ]} = spot;
    const drop = 19;
    const y = ceiling - drop;
    plane({className: "museum-lamp-arm", x, y: y + drop / 2, z, w: 3.6, h: drop});
    plane({className: "museum-lamp-arm", x, y: y + drop / 2, z, w: 3.6, h: drop, ry: 90});
    plane({className: "museum-lamp-adapter", x, y: ceiling - 3.5,
      z, w: 12, h: 6});

    // Keep the optical axis pointed at the work when the visitor walks past.
    // The two rotations send local +Z towards the target in the room.
    const dx = targetX - x, dy = targetY - y, dz = targetZ - z;
    const yaw = Math.atan2(dx, dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    const unit = plane({className: "museum-spotlight", x, y, z, w: 1, h: 1});
    unit.style.transform = `translate3d(${x}px,${-y}px,${z}px) rotateY(${yaw}rad) rotateX(${pitch}rad)`;
    const radius = 8.5, length = 25, faces = 8;
    const throwLength = Math.hypot(dx, dy, dz);
    const toLens = (length + .12) / throwLength;
    spot.lens = {x: x + toLens * dx, y: y + toLens * dy, z: z + toLens * dz};
    const apothem = radius * Math.cos(Math.PI / faces);
    const facetWidth = 2 * radius * Math.sin(Math.PI / faces);
    for (let i = 0; i < faces; i++) {
      const side = document.createElement("span");
      side.className = "museum-lamp-facet";
      side.style.width = facetWidth + .15 + "px";
      side.style.height = length + "px";
      side.style.setProperty("--metal-tone", [49, 44, 34, 28, 22, 22, 28, 39][i]);
      side.style.transform = `rotateZ(${i * 360 / faces}deg) translateY(${-apothem}px) translateZ(${length / 2}px) rotateX(90deg) translate(-50%, -50%)`;
      unit.append(side);
    }
    ["back", "lens"].forEach((face, i) => {
      const cap = document.createElement("span");
      cap.className = "museum-lamp-" + face;
      cap.style.width = cap.style.height = radius * 2 + "px";
      cap.style.transform = `translateZ(${i ? length + .12 : -.12}px) translate(-50%, -50%)`;
      if (i) {
        cap.style.setProperty("--lens-rgb", spot.rgb.join(" "));
        if (spot.keyFor !== undefined) cap.dataset.keyFor = spot.keyFor;
      }
      unit.append(cap);
    });
    if (spot.keyFor === undefined) return;

    // Intersect the same optical axis with the floor. The oblique footprint is
    // longer along the throw and loses intensity with distance and incidence.
    const incidence = -dy / throwLength;
    const floorDistance = spot.lens.y / incidence;
    const halfWidth = floorDistance * Math.tan(spot.spread * Math.PI / 180);
    const floorScale = y / -dy;
    const beam = plane({className: "museum-floor-beam", x: x + floorScale * dx,
      y: .16, z: z + floorScale * dz, w: 2 * halfWidth / incidence, h: 2 * halfWidth,
      rx: 90, rz: Math.atan2(dz, dx) * 180 / Math.PI});
    beam.style.setProperty("--beam-rgb", spot.rgb.join(" "));
    beam.style.setProperty("--beam-level", (.24 * incidence * (370 / floorDistance) ** 2).toFixed(3));
  }

  const bayW = 131;
  const bayH = bayW * 1536 / 1024;
  const bayTop = 224 + .172 * bayH;
  const bayOffset = .065 * bayW;

  // Project the wall's photographed pool of light onto the paper at the
  // same coordinates. Keep the lighting and replace the plaster colour.
  window.lightGalleryWallLabel = function (card, centre, pose, pixels) {
    const left = pose.x - pose.w / 2 - (centre + bayOffset - bayW / 2);
    const top = bayTop - (pose.y + pose.h / 2);
    card.style.setProperty('--bay-size', bayW * pixels + 'px ' + bayH * pixels + 'px');
    card.style.setProperty('--bay-position', -left * pixels + 'px ' + -top * pixels + 'px');
    card.classList.add('wall-label');
  };

  function installPictureBays(plane, centres) {
    const texture = new Image();
    texture.onload = () => {
      // On the source photograph the lens is at (34%, 17.2%), and the
      // horizontal busbar runs from 8.45% to 9.92% of the image height.
      const railLength = centres[0] - centres[centres.length - 1] + bayW;
      plane({className: "museum-wall-rail", x: (centres[0] + centres[centres.length - 1]) / 2 + bayOffset,
        y: bayTop - .09185 * bayH, z: far + .17, w: railLength, h: .0147 * bayH});
      centres.forEach(x => {
        const bay = plane({className: "museum-picture-bay", x: x + bayOffset, y: bayTop - bayH / 2,
          z: far + .25, w: bayW, h: bayH, pixels: 4});
        bay.style.backgroundImage = `url("${texture.src}")`;
        // Limit the actual print to the plaster above the skirting.
        const beyondFloor = Math.max(0, 8 - (bayTop - bayH));
        if (beyondFloor) bay.style.clipPath = `inset(0 0 ${beyondFloor / bayH * 100}% 0)`;
      });
    };
    texture.src = "assets/gallery-bay.webp";
  }

  window.installGalleryTableLight = function (top, table) {
    const {x, y, z, w, d} = table;
    const left = x - w / 2, back = z - d / 2;
    const pixels = parseFloat(top.style.width) / w;
    const reflections = readingLights.map(light => {
      const spread = document.createElement("span");
      spread.className = "table-light-spread";
      spread.style.left = (light.target[0] - left) * 100 / w + "%";
      spread.style.top = (light.target[2] - back) * 100 / d + "%";
      top.append(spread);
      const sheen = document.createElement("span");
      sheen.className = "table-light-sheen";
      top.append(sheen);
      return {light, sheen};
    });
    // Intersect the eye-to-virtual-lamp line with the satin-finished slab.
    // Only the small reflection layers move; the photographic grain stays still.
    window.updateGalleryTableLight = (eyeX, eyeY, eyeZ) => {
      if (Math.abs(eyeX - x) > w || eyeY <= y) return;
      for (const {light, sheen} of reflections) {
        const lens = light.lens;
        const t = (eyeY - y) / (eyeY + lens.y - 2 * y);
        const localX = eyeX + t * (lens.x - eyeX) - left;
        const localZ = eyeZ + t * (lens.z - eyeZ) - back;
        sheen.style.transform = `translate3d(${(localX * pixels).toFixed(1)}px,${(localZ * pixels).toFixed(1)}px,0) translate(-50%,-50%)`;
      }
    };
    window.updateGalleryTableLight(x, 207, -919);
  };

  window.lightGalleryPrint = function (paper, x, y, z, angle, width) {
    const nearest = readingLights.reduce((a, b) => Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b);
    const pixels = parseFloat(paper.style.width) / width;
    // A slightly raised paper edge casts a fraction of a centimetre of shadow.
    const scale = .28 * pixels / (nearest.lens.y - y);
    const dx = (x - nearest.lens.x) * scale, dz = (z - nearest.lens.z) * scale;
    const theta = angle * Math.PI / 180;
    paper.style.setProperty("--paper-shadow-x", (Math.cos(theta) * dx + Math.sin(theta) * dz).toFixed(2) + "px");
    paper.style.setProperty("--paper-shadow-y", (-Math.sin(theta) * dx + Math.cos(theta) * dz).toFixed(2) + "px");
  };

  window.buildGalleryRoom = function (plane) {
    const middleX = (west + east) / 2;
    const middleZ = (far + near) / 2;
    const pictureRun = pictureCentres[0] - pictureCentres[pictureCentres.length - 1];
    const floor = plane({className: "museum-floor", x: middleX, y: 0, z: middleZ,
      w: width, h: depth, rx: 90});
    floor.style.setProperty("--museum-floor-light", [
      floorWash(pictureCentres[0] - pictureRun / 2, -966, pictureRun / 2 + 160, 115, "rgba(188,147,130,.085)"),
      floorWash(lastPictureX - 415, -925, 320, 119, "rgba(220,189,157,.14)")
    ].join(", "));

    const wall = plane({className: "museum-art-wall", x: middleX, y: ceiling / 2,
      z: far, w: width, h: ceiling});
    const wallLights = [
      wallWash(237, 183, 133, 179, "rgba(173,98,78,.13)"),
      wallWash(lastPictureX - 400, 181, 345, 178, "rgba(184,112,91,.10)")
    ];
    wall.style.setProperty("--museum-wall-light", wallLights.join(", "));
    installPictureBays(plane, pictureCentres);

    // This shaded joint sits below the lowest frame, against the rear wall.
    plane({className: "museum-skirting", x: middleX, y: 4.5, z: far + .45,
      w: width, h: 9});
    plane({className: "museum-ceiling", x: middleX, y: ceiling, z: middleZ,
      w: width, h: depth, rx: -90});
    plane({className: "museum-side-wall", x: west, y: ceiling / 2, z: middleZ,
      w: depth, h: ceiling, ry: 90});
    plane({className: "museum-side-wall", x: east, y: ceiling / 2, z: middleZ,
      w: depth, h: ceiling, ry: -90});

    // Shallow projecting walls frame the walk in, then open onto the long hanging wall.
    [
      {x: -250, end: -405, direction: 1},
      {x: 384, end: -705, direction: -1}
    ].forEach(({x, end, direction}) => {
      const length = near - end;
      plane({className: "museum-entry-wall", x, y: ceiling / 2, z: end + length / 2,
        w: length, h: ceiling, ry: direction * 90});
      const outer = direction > 0 ? west : east;
      const returnX = (x + outer) / 2;
      plane({className: "museum-return-wall", x: returnX, y: ceiling / 2, z: end,
        w: Math.abs(outer - x), h: ceiling, ry: 180});
      plane({className: "museum-entry-base", x: x + direction * .4,
        y: 4.5, z: end + length / 2, w: length, h: 9, ry: direction * 90});
    });

    // A recessed clerestory gives the opening room a visible source for the sidelight.
    plane({className: "museum-clerestory", x: -249.4, y: 281, z: -84,
      w: 463, h: 42, ry: 90});

    [-78, 285].forEach(x => {
      plane({className: "museum-track", x, y: ceiling - .8, z: -111,
        w: 5, h: 1710, rx: -90});
    });
    spotlights.forEach(spot => trackSpot(plane, spot));
    const first = readingLights[0], last = readingLights[readingLights.length - 1];
    plane({className: "museum-track", x: (first.x + last.x) / 2, y: ceiling - .8, z: first.z,
      w: first.x - last.x + 85, h: 5, rx: -90});
    readingLights.forEach(spot => trackSpot(plane, spot));
  };
})();
