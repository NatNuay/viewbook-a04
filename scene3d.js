/* ViewBook 3D room: an isometric cut-away room with a desk, a computer monitor,
   the CD player and the acrylic CD rack (three.js). The page opens straight into
   the room; picking a CD flies it into the player and the camera zooms to the
   monitor, where the slide appears. Falls back to the 2D scene without WebGL. */
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const body = document.body;
const studio = document.querySelector('.studio');
const dialog = document.querySelector('#screen');
const topic = document.querySelector('.station-topic');
const heading = document.querySelector('.station-heading');
const cards = [...document.querySelectorAll('.cd-rack .disc')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const coarse = matchMedia('(pointer: coarse)').matches;
const levels = () => window.VB_LEVELS || [0, 0, 0, 0];
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = v => Math.max(0, Math.min(1, v));
const ease = {
  inOut: k => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
  out: k => 1 - Math.pow(1 - k, 3),
  back: k => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2),
  bounce: k => {
    const n = 7.5625, d = 2.75;
    if (k < 1 / d) return n * k * k;
    if (k < 2 / d) return n * (k -= 1.5 / d) * k + .75;
    if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + .9375;
    return n * (k -= 2.625 / d) * k + .984375;
  }
};

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
  catch { return false; }
}
function giveUp(err) {
  if (err) console.warn('3D room unavailable, using the 2D scene.', err);
  body.classList.remove('has-3d', 'boot3d', 'view-room', 'view-rack', 'view-monitor');
  document.dispatchEvent(new CustomEvent('vb:3d-ready', { detail: { failed: true } }));
}

if (webglOK()) {
  try { init(); } catch (err) { giveUp(err); }
} else giveUp();

function init() {
  /* ---------- renderer ---------- */
  const canvas = document.createElement('canvas');
  canvas.id = 'stage3d';
  canvas.setAttribute('aria-hidden', 'true');
  studio.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .5;
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 400);

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0xf3ecff, 0x4a2a5a, .75));
  const key = new THREE.DirectionalLight(0xfff3e4, 2.1);
  key.position.set(26, 46, 30);
  key.castShadow = true;
  key.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 120 });
  key.shadow.bias = -.0005; key.shadow.normalBias = .04;
  scene.add(key); scene.add(key.target);
  const fill = new THREE.DirectionalLight(0xc8a6ff, .55); fill.position.set(-10, 18, 34); scene.add(fill);

  /* ---------- textures ---------- */
  function canvasTex(w, h, draw, srgb = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  }
  function rand(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

  const hexFloorTex = canvasTex(2048, 2048, (g, w) => {
    g.fillStyle = '#efe8f6'; g.fillRect(0, 0, w, w);
    const r = rand(11), s = 92, hh = Math.sqrt(3) * s;
    for (let col = -1; col < w / (s * 1.5) + 1; col++) for (let row = -1; row < w / hh + 1; row++) {
      const cx = col * s * 1.5, cy = row * hh + (col % 2 ? hh / 2 : 0);
      g.beginPath();
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.lineTo(cx + Math.cos(a) * (s - 3), cy + Math.sin(a) * (s - 3)); }
      g.closePath();
      const v = 236 + (r() * 12 | 0);
      g.fillStyle = `rgb(${v},${v - 6},${v + 6})`; g.fill();
      g.strokeStyle = 'rgba(160,140,180,.55)'; g.lineWidth = 3; g.stroke();
    }
  });

  const ringTex = canvasTex(512, 512, (g, w) => { // CD face
    const c = w / 2;
    const conic = g.createConicGradient(0, c, c);
    ['#c9d3ea', '#f3a9d6', '#ffe08a', '#9cf0c8', '#8fc6ff', '#c9a8ff', '#c9d3ea'].forEach((col, i, a) => conic.addColorStop(i / (a.length - 1), col));
    g.fillStyle = conic; g.beginPath(); g.arc(c, c, c, 0, 6.29); g.fill();
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = `rgba(255,255,255,${.04 + (i % 3) * .03})`; g.lineWidth = 1;
      g.beginPath(); g.arc(c, c, c * (.36 + i * .007), 0, 6.29); g.stroke();
    }
    g.fillStyle = 'rgba(210,220,232,.95)'; g.beginPath(); g.arc(c, c, c * .33, 0, 6.29); g.fill();
    g.fillStyle = 'rgba(170,184,200,.9)'; g.beginPath(); g.arc(c, c, c * .27, 0, 6.29); g.fill();
    g.fillStyle = 'rgba(235,240,248,.9)'; g.beginPath(); g.arc(c, c, c * .2, 0, 6.29); g.fill();
  });

  const glowTex = canvasTex(256, 256, (g, w) => {
    const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,240,170,1)'); grd.addColorStop(.4, 'rgba(255,214,90,.45)'); grd.addColorStop(1, 'rgba(255,200,60,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
  });

  const matTex = canvasTex(512, 512, (g, w) => { // rubber platter mat
    const c = w / 2; g.fillStyle = '#16191d'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 60; i++) { g.strokeStyle = i % 2 ? '#22262c' : '#101215'; g.lineWidth = 2.4; g.beginPath(); g.arc(c, c, 30 + i * 3.8, 0, 6.29); g.stroke(); }
  });

  const keysTex = canvasTex(512, 160, (g, w, h) => { // keyboard keys
    g.fillStyle = '#e9ecf1'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 5; row++) for (let col = 0; col < 15; col++) {
      g.fillStyle = '#fbfcfe'; g.strokeStyle = '#cfd5de';
      g.beginPath(); g.roundRect(8 + col * 33.2, 8 + row * 29.5, 28, 24, 4); g.fill(); g.stroke();
    }
  });

  /* ---------- materials ---------- */
  const M = {
    wallCream: new THREE.MeshStandardMaterial({ color: 0xf0e2b2, roughness: .92 }),
    wallPurple: new THREE.MeshPhysicalMaterial({ color: 0xa04db7, roughness: .55, clearcoat: .35, clearcoatRoughness: .3 }),
    wallEdge: new THREE.MeshStandardMaterial({ color: 0xf7efd6, roughness: .8 }),
    floor: new THREE.MeshStandardMaterial({ map: hexFloorTex, roughness: .55 }),
    floorEdge: new THREE.MeshStandardMaterial({ color: 0xe9dcf2, roughness: .7 }),
    niche: new THREE.MeshStandardMaterial({ color: 0x3a1747, roughness: .8 }),
    nicheRim: new THREE.MeshPhysicalMaterial({ color: 0xb966cc, roughness: .45, clearcoat: .5 }),
    desk: new THREE.MeshPhysicalMaterial({ color: 0x17161b, roughness: .38, clearcoat: .6, clearcoatRoughness: .2 }),
    black: new THREE.MeshStandardMaterial({ color: 0x141418, metalness: .6, roughness: .4 }),
    white: new THREE.MeshPhysicalMaterial({ color: 0xf4f5f8, roughness: .35, clearcoat: .6 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xd8dce3, metalness: .85, roughness: .28 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xe6f2ff, roughness: .04, clearcoat: 1, transparent: true, opacity: .3, depthWrite: false }),
    neon: new THREE.MeshBasicMaterial({ color: 0x9effe0, toneMapped: false }),
    alu: new THREE.MeshPhysicalMaterial({ color: 0xd3d9e2, metalness: .9, roughness: .3, anisotropy: .7, clearcoat: .3 }),
    graphite: new THREE.MeshPhysicalMaterial({ color: 0x1b2028, metalness: .5, roughness: .32, clearcoat: 1, clearcoatRoughness: .08 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .1 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: .85 }),
    cone: new THREE.MeshPhysicalMaterial({ color: 0x1e232b, roughness: .55, sheen: 1, sheenColor: 0x6c7a92 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x07090c, roughness: .6 }),
    smoked: new THREE.MeshPhysicalMaterial({ color: 0x9ab9de, roughness: .04, clearcoat: 1, transparent: true, opacity: .26, depthWrite: false, side: THREE.DoubleSide }),
    acrylic: new THREE.MeshPhysicalMaterial({ color: 0xdcecff, roughness: .05, clearcoat: 1, transparent: true, opacity: .24, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 }),
    acrylicEdge: new THREE.MeshPhysicalMaterial({ color: 0xf2f8ff, roughness: .05, clearcoat: 1, transparent: true, opacity: .55, depthWrite: false }),
    casePlastic: new THREE.MeshPhysicalMaterial({ color: 0xe9eef5, roughness: .25, clearcoat: 1, clearcoatRoughness: .1 }),
    disc: new THREE.MeshPhysicalMaterial({ map: ringTex, metalness: .55, roughness: .16, iridescence: 1, iridescenceIOR: 1.32, iridescenceThicknessRange: [180, 780], clearcoat: 1, envMapIntensity: 1.7, side: THREE.DoubleSide }),
    discEdge: new THREE.MeshStandardMaterial({ color: 0xdfe5ee, metalness: 1, roughness: .2 }),
    ledRing: new THREE.MeshBasicMaterial({ color: 0x9ad8ff, toneMapped: false }),
    ledStrip: new THREE.MeshBasicMaterial({ color: 0xffd86b, toneMapped: false })
  };
  const box = (w, h, d, r = .03, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001));
  const at = (m, x, y, z) => { m.position.set(x, y, z); return m; };
  const mesh = (geo, mat, cast = true, recv = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; return m; };

  /* ---------- the room ---------- */
  const ROOM = 20, WALL_H = 28, WT = 1.1, CORNER = 6.5;
  const room = new THREE.Group(); scene.add(room);
  function roundedRect(x0, y0, x1, y1, r) { // rounded only at (x1, y1)
    const s = new THREE.Shape();
    s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1 - r);
    s.quadraticCurveTo(x1, y1, x1 - r, y1);
    s.lineTo(x0, y1); s.closePath();
    return s;
  }
  { // floor slab, rounded at the front corner
    const shape = roundedRect(-ROOM - WT, -ROOM - WT, ROOM, ROOM, CORNER);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: true, bevelThickness: .25, bevelSize: .25, bevelSegments: 3, curveSegments: 24 });
    geo.rotateX(Math.PI / 2); // shape XY -> XZ, extruded downward
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + ROOM) / (2 * ROOM), (pos.getZ(i) + ROOM) / (2 * ROOM));
    const slab = mesh(geo, [M.floor, M.floorEdge], false, true);
    slab.position.y = -.25; room.add(slab);
  }
  { // left wall (x = -ROOM), cream
    const geo = new THREE.ExtrudeGeometry(roundedRect(-ROOM - WT, -1.4, ROOM, WALL_H, CORNER), { depth: WT, bevelEnabled: true, bevelThickness: .2, bevelSize: .2, bevelSegments: 3, curveSegments: 24 });
    const wall = mesh(geo, [M.wallCream, M.wallEdge]);
    wall.rotation.y = -Math.PI / 2; wall.position.set(-ROOM, 0, 0); // shape x -> world z, depth -> outward
    room.add(wall);
  }
  { // back wall (z = -ROOM), purple
    const geo = new THREE.ExtrudeGeometry(roundedRect(-ROOM - WT, -1.4, ROOM, WALL_H, CORNER), { depth: WT, bevelEnabled: true, bevelThickness: .2, bevelSize: .2, bevelSegments: 3, curveSegments: 24 });
    const wall = mesh(geo, [M.wallPurple, M.wallEdge]);
    wall.position.set(0, 0, -ROOM - WT); room.add(wall);
  }
  // hexagonal niches on the purple wall
  const hexShape = r => { const s = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; };
  const rimShape = hexShape(2.15); rimShape.holes.push(hexShape(1.75));
  const rimGeo = new THREE.ExtrudeGeometry(rimShape, { depth: .45, bevelEnabled: true, bevelThickness: .08, bevelSize: .08, bevelSegments: 2 });
  const holeGeo = new THREE.ShapeGeometry(hexShape(1.8));
  const nicheLights = [];
  [[4, 21], [8.2, 23.4], [12.4, 21], [8.2, 18.6], [16.6, 18.6], [12.4, 16.2], [16.6, 23.4]].forEach(([x, y], i) => {
    const g = new THREE.Group(); g.position.set(x, y, -ROOM + .22); room.add(g);
    g.add(mesh(rimGeo, M.nicheRim));
    const hole = new THREE.Mesh(holeGeo, i % 3 ? M.niche : new THREE.MeshBasicMaterial({ color: 0x2b0f38, toneMapped: false }));
    hole.position.z = .03; g.add(hole);
    if (!(i % 3)) nicheLights.push(hole);
  });
  // neon wave on the cream wall
  const wavePts = [];
  for (let i = 0; i <= 60; i++) {
    const k = i / 60;
    wavePts.push(new THREE.Vector3(-ROOM + .55, 2.5 + k * 22.5 + Math.sin(k * Math.PI * 4.2) * 1.6, lerp(12, -15.5, k) + Math.sin(k * Math.PI * 4.2 + 1.2) * 1.9));
  }
  const neon = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wavePts), 300, .2, 10, false), M.neon);
  room.add(neon);
  const neonLights = [new THREE.PointLight(0x9effe0, 14, 16, 1.6), new THREE.PointLight(0x9effe0, 14, 16, 1.6)];
  neonLights[0].position.set(-ROOM + 2.5, 8, 5); neonLights[1].position.set(-ROOM + 2.5, 19, -8);
  neonLights.forEach(l => room.add(l));
  // shelves, books and two CD cases on the cream wall
  const texLoader = new THREE.TextureLoader();
  function artMat(src, crop = true) {
    const t = texLoader.load(src); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    if (crop) { t.offset.set(0, .003); t.repeat.set(1, .797); }
    return new THREE.MeshPhysicalMaterial({ map: t, roughness: .5, clearcoat: .6, envMapIntensity: .35 });
  }
  [[17.2, -10.5], [14, -5.5]].forEach(([y, z], s) => {
    room.add(at(mesh(box(2.6, .32, 7.5, .06), M.desk), -ROOM + 1.3, y, z));
    const cols = [[0x5b7cf0, 0x9ad15a, 0xf6a14a], [0xb06ad0, 0xf2d24b]][s];
    cols.forEach((c, i) => {
      const b = mesh(box(1.6, 2.1 - i * .2, .35, .04), new THREE.MeshStandardMaterial({ color: c, roughness: .6 }));
      b.position.set(-ROOM + 1.2, y + .16 + (2.1 - i * .2) / 2, z - 2.8 + i * .45); b.rotation.x = i === 2 ? -.25 : 0; room.add(b);
    });
    const caseBox = mesh(box(.12, 1.31, 1.4, .03), [artMat(s ? 'pages/sleeve-10.webp' : 'pages/sleeve-3.webp'), M.casePlastic, M.casePlastic, M.casePlastic, M.casePlastic, M.casePlastic]);
    caseBox.position.set(-ROOM + 1.05, y + .16 + .66, z + 1.6); caseBox.rotation.z = -.12; room.add(caseBox);
    room.add(at(mesh(box(1.4, 1, 1.4, .1), new THREE.MeshPhysicalMaterial({ color: s ? 0xf6a14a : 0x9b5bd6, roughness: .4, clearcoat: .5 })), -ROOM + 1.3, y + .66, z + 3.2));
  });
  { // framed poster: the ViewBook cover
    const frame = mesh(box(.3, 5.6, 9.6, .08), M.black); frame.position.set(-ROOM + .2, 10.5, 3.5); room.add(frame);
    const t = texLoader.load('pages/01.webp'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 5.18), new THREE.MeshStandardMaterial({ map: t, roughness: .5 }));
    pic.rotation.y = Math.PI / 2; pic.position.set(-ROOM + .37, 10.5, 3.5); room.add(pic);
  }
  { // plant in a white pot
    const p = new THREE.Group(); p.position.set(-16.3, 0, -16.2); room.add(p);
    p.add(at(mesh(new THREE.CylinderGeometry(1.7, 1.5, 4.6, 40), M.white), 0, 2.3, 0));
    p.add(at(mesh(new THREE.CylinderGeometry(1.55, 1.55, .1, 40), new THREE.MeshStandardMaterial({ color: 0x3b2a20 })), 0, 4.5, 0));
    const r = rand(5), stem = new THREE.MeshStandardMaterial({ color: 0x6b4a5a, roughness: .8 });
    const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.32, 0), new THREE.MeshStandardMaterial({ color: 0xb779c9, roughness: .6 }), 220);
    leaves.castShadow = true; let n = 0; const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let b = 0; b < 7; b++) {
      const a = b / 7 * 6.28 + r(), len = 4 + r() * 4, tilt = .25 + r() * .35;
      const dir = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
      const br = mesh(new THREE.CylinderGeometry(.06, .12, len, 6), stem);
      br.position.copy(dir.clone().multiplyScalar(len / 2)).add(new THREE.Vector3(0, 4.5, 0));
      br.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); p.add(br);
      for (let i = 0; i < 31 && n < 220; i++, n++) {
        const k = .35 + r() * .65, c = dir.clone().multiplyScalar(len * k).add(new THREE.Vector3((r() - .5) * 1.6, 4.5 + (r() - .5) * 1.2, (r() - .5) * 1.6));
        mtx.compose(c, q.setFromEuler(e.set(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(1, .5 + r() * .6, 1).multiplyScalar(.7 + r() * .7));
        leaves.setMatrixAt(n, mtx);
      }
    }
    p.add(leaves);
  }
  { // round glass coffee table + cushions
    const t = new THREE.Group(); t.position.set(5, 0, 7.5); room.add(t);
    t.add(at(mesh(new THREE.CylinderGeometry(3.3, 3.3, .22, 64), M.glass, false, false), 0, 4.4, 0));
    const rim = mesh(new THREE.TorusGeometry(3.3, .08, 8, 96), M.black); rim.rotation.x = Math.PI / 2; rim.position.y = 4.4; t.add(rim);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .6; t.add(at(mesh(new THREE.CylinderGeometry(.08, .08, 4.4, 8), M.black), Math.cos(a) * 2.9, 2.2, Math.sin(a) * 2.9)); }
    [[0xf6a14a, -1.2, .3, .4], [0x5b7cf0, .6, -.5, -.3], [0x9ad15a, .2, .9, 1.1]].forEach(([c, x, z, r]) => {
      const sheet = mesh(box(1.6, .04, 1.2, .01), new THREE.MeshStandardMaterial({ color: c, roughness: .7 })); sheet.position.set(x, 4.55, z); sheet.rotation.y = r; t.add(sheet);
    });
    [[0xa9d36b, 10.5, 11.5], [0xf6a14a, 14.6, 9.6]].forEach(([c, x, z]) => {
      const cu = mesh(new THREE.SphereGeometry(2.6, 40, 24), new THREE.MeshPhysicalMaterial({ color: c, roughness: .75, sheen: 1, sheenColor: 0xffffff }));
      cu.scale.set(1, .42, 1); cu.position.set(x, 1.05, z); room.add(cu);
    });
  }
  { // tall round shelf tower
    const t = new THREE.Group(); t.position.set(16, 0, -15.8); room.add(t);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .78; t.add(at(mesh(new THREE.CylinderGeometry(.09, .09, 22, 8), M.black), Math.cos(a) * 2, 11, Math.sin(a) * 2)); }
    [4, 9.5, 15, 20.5].forEach(y => t.add(at(mesh(new THREE.CylinderGeometry(2.15, 2.15, .14, 48), M.glass, false, false), 0, y, 0)));
    const ring = mesh(new THREE.TorusGeometry(2.1, .06, 8, 64), M.neon, false, false); ring.rotation.x = Math.PI / 2; ring.position.y = 22; t.add(ring);
    t.add(at(mesh(new THREE.CylinderGeometry(.35, .3, 1, 20), M.white), -.6, 4.6, .3));
    t.add(at(mesh(new THREE.CylinderGeometry(.35, .3, 1.2, 20), new THREE.MeshStandardMaterial({ color: 0xf6a14a })), .6, 4.7, -.2));
    t.add(at(mesh(box(1.4, .2, 1.1, .03), new THREE.MeshStandardMaterial({ color: 0xf6a14a })), 0, 9.7, 0));
    t.add(at(mesh(box(1.6, 1.1, .5, .1), M.black), 0, 21.2, 0));
  }

  /* ---------- the desk ---------- */
  const DESK_Y = 7.5;
  const desk = new THREE.Group(); desk.position.set(-.8, 0, -15.9); room.add(desk);
  desk.add(at(mesh(box(23, .5, 7.6, .12), M.desk), 0, DESK_Y - .25, 0));
  for (const sx of [-1, 1]) {
    desk.add(at(mesh(box(.6, DESK_Y - .5, .6, .08), M.black), sx * 10, (DESK_Y - .5) / 2, 0));
    desk.add(at(mesh(box(.7, .45, 6.8, .1), M.black), sx * 10, .22, 0));
  }
  desk.add(at(mesh(box(19.4, .5, .4, .06), M.black), 0, DESK_Y - .9, -2.4));
  // keyboard, mouse, pen cup, little box
  room.add(at(mesh(box(4.6, .22, 1.5, .08), [M.white, M.white, new THREE.MeshStandardMaterial({ map: keysTex, roughness: .5 }), M.white, M.white, M.white]), -6, DESK_Y + .11, -13.4));
  room.add(at(mesh(box(.7, .28, 1.1, .3), M.white), -2.7, DESK_Y + .14, -13.4));
  const cup = new THREE.Group(); cup.position.set(-11.2, DESK_Y, -17.8); room.add(cup);
  cup.add(at(mesh(new THREE.CylinderGeometry(.55, .5, 1.4, 24), M.white), 0, .7, 0));
  [0xf6a14a, 0x5b7cf0, 0x9ad15a].forEach((c, i) => { const p = mesh(new THREE.CylinderGeometry(.05, .05, 2, 6), new THREE.MeshStandardMaterial({ color: c })); p.position.set(-.15 + i * .15, 1.6, (i - 1) * .1); p.rotation.z = (i - 1) * .18; cup.add(p); });
  room.add(at(mesh(box(1.7, 1.4, 1.7, .08), new THREE.MeshPhysicalMaterial({ color: 0x8f86e0, roughness: .35, clearcoat: .6 })), -11.4, DESK_Y + .7, -14.6));
  // chair
  { const c = new THREE.Group(); c.position.set(-5.2, 0, -8.6); c.rotation.y = .25; room.add(c);
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28; const leg = mesh(box(2.4, .25, .35, .08), M.black); leg.position.set(Math.cos(a) * 1.2, .5, Math.sin(a) * 1.2); leg.rotation.y = -a; c.add(leg); c.add(at(mesh(new THREE.SphereGeometry(.25, 12, 8), M.black), Math.cos(a) * 2.3, .25, Math.sin(a) * 2.3)); }
    c.add(at(mesh(new THREE.CylinderGeometry(.22, .22, 4, 12), M.black), 0, 2.4, 0));
    c.add(at(mesh(box(4.6, .7, 4.3, .35, 4), M.white), 0, 4.6, 0));
    const back = mesh(box(4.4, 4.6, .55, .27, 4), M.white); back.position.set(0, 7.2, 2.05); back.rotation.x = .16; c.add(back);
  }
  // computer monitor (generic, no logo)
  const monitor = new THREE.Group(); monitor.position.set(-6, DESK_Y, -18.1); room.add(monitor);
  monitor.add(at(mesh(box(2.4, .16, 1.8, .07), M.silver), 0, .08, .2));
  const neck = mesh(box(.75, 3.6, .3, .1), M.silver); neck.position.set(0, 1.9, -.25); neck.rotation.x = -.12; monitor.add(neck);
  const SW = 6.4, SH = 3.6, SCREEN_Y = 4.55;
  monitor.add(at(mesh(box(SW + .5, SH + 1.15, .32, .2), [M.silver, M.silver, M.silver, M.silver, M.dark, M.silver]), 0, SCREEN_Y - .3, .05));
  const screenMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), screenMat);
  screen.position.set(0, SCREEN_Y, .23); monitor.add(screen);
  const chin = mesh(box(SW + .5, .7, .33, .2), M.silver); chin.position.set(0, SCREEN_Y - SH / 2 - .5, .055); monitor.add(chin);
  const screenGlow = new THREE.PointLight(0x9fb7ff, 6, 12, 1.6); screenGlow.position.set(0, SCREEN_Y, 2.5); monitor.add(screenGlow);
  const idleScreen = canvasTex(1600, 900, () => {});
  function drawIdleScreen() {
    const g = idleScreen.image.getContext('2d'), w = 1600, h = 900;
    const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#1b1036'); grd.addColorStop(.55, '#33195a'); grd.addColorStop(1, '#0d2a4a');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const r = rand(3);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${.15 + r() * .7})`; g.beginPath(); g.arc(r() * w, r() * h, r() * 2.2, 0, 6.29); g.fill(); }
    g.textAlign = 'center'; g.fillStyle = '#fff5ba'; g.shadowColor = '#ffe242'; g.shadowBlur = 30;
    g.font = '190px VBBrush, "Segoe Print", cursive'; g.fillText('ViewBook', w / 2, 430);
    g.shadowBlur = 0; g.font = '600 64px system-ui, sans-serif'; g.fillStyle = '#ffd86b'; g.fillText('by A04', w / 2, 540);
    g.font = '500 46px system-ui, sans-serif'; g.fillStyle = '#d9e4ff'; g.fillText('Insert a CD to start  ♪', w / 2, 700);
    idleScreen.needsUpdate = true;
  }
  drawIdleScreen();
  screenMat.map = idleScreen;

  /* ---------- CD (shared geometry) ---------- */
  const R = .6;
  const discGold = M.disc.clone(); discGold.color.set(0xffc94a); discGold.metalness = .85; discGold.iridescenceIOR = 1.5;
  const discFace = new THREE.RingGeometry(.075, R, 96, 1);
  const discEdgeGeo = new THREE.CylinderGeometry(R, R, .014, 96, 1, true);
  function makeDisc(face = M.disc) {
    const g = new THREE.Group();
    const front = mesh(discFace, face, true, false); front.position.z = .007;
    const back = mesh(discFace, face, false, false); back.position.z = -.007; back.rotation.y = Math.PI;
    const edge = mesh(discEdgeGeo, M.discEdge, false, false); edge.rotation.x = Math.PI / 2;
    g.add(front, back, edge);
    return g;
  }

  /* ---------- CD player ---------- */
  const player = new THREE.Group(); scene.add(player);
  const PW = 4.6, PH = .62, PD = 2.8;
  player.add(at(mesh(box(PW, PH, PD, .16, 5), M.alu), 0, PH / 2, 0));
  const plate = mesh(box(PW - .22, .05, PD - .22, .025), M.graphite); plate.position.y = PH + .005; player.add(plate);
  const topY = PH + .03;
  // well + platter
  const well = new THREE.Group(); well.position.set(0, topY, -.05); player.add(well);
  well.add(at(mesh(new THREE.CylinderGeometry(.86, .86, .02, 96), M.dark), 0, .005, 0));
  const chromeRing = mesh(new THREE.TorusGeometry(.88, .028, 16, 128), M.chrome); chromeRing.rotation.x = Math.PI / 2; chromeRing.position.y = .02; well.add(chromeRing);
  const led = mesh(new THREE.TorusGeometry(.95, .016, 8, 160), M.ledRing, false, false); led.rotation.x = Math.PI / 2; led.position.y = .02; well.add(led);
  const platter = new THREE.Group(); platter.position.y = .035; well.add(platter);
  platter.add(mesh(new THREE.CylinderGeometry(.66, .66, .024, 96), new THREE.MeshStandardMaterial({ map: matTex, roughness: .9 })));
  platter.add(at(mesh(new THREE.CylinderGeometry(.055, .065, .09, 24), M.chrome), 0, .05, 0));
  // speakers
  const speakers = [];
  const coneGeo = new THREE.LatheGeometry([0, .06, .14, .24, .34, .44, .5].map((r, i) => new THREE.Vector2(r + .001, -.09 + i * i * .0028)), 64);
  for (const sx of [-1, 1]) {
    const s = new THREE.Group(); s.position.set(sx * 1.72, topY, -.05); player.add(s);
    const rimT = mesh(new THREE.TorusGeometry(.56, .035, 16, 96), M.chrome); rimT.rotation.x = Math.PI / 2; rimT.position.y = .02; s.add(rimT);
    s.add(at(mesh(new THREE.CylinderGeometry(.55, .55, .01, 64), M.dark), 0, -.01, 0));
    const pump = new THREE.Group(); s.add(pump);
    pump.add(at(mesh(coneGeo, M.cone), 0, .07, 0));
    const surround = mesh(new THREE.TorusGeometry(.5, .028, 12, 80), M.rubber); surround.rotation.x = Math.PI / 2; surround.position.y = .02; pump.add(surround);
    const cap = mesh(new THREE.SphereGeometry(.14, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.graphite); cap.scale.y = .45; cap.position.y = -.02; pump.add(cap);
    speakers.push(pump);
  }
  // hinged smoked lid
  const lidHinge = new THREE.Group(); lidHinge.position.set(0, topY + .06, -1.03); player.add(lidHinge);
  const lid = mesh(box(1.98, .05, 1.98, .025), M.smoked, false, false); lid.position.set(0, .03, .98); lidHinge.add(lid);
  for (const sx of [-1, 1]) { const h = mesh(new THREE.CylinderGeometry(.04, .04, .22, 16), M.chrome); h.rotation.z = Math.PI / 2; h.position.set(sx * .55, 0, 0); lidHinge.add(h); }
  // front panel: VFD display, buttons, knob
  const bezel = mesh(box(1.96, .38, .05, .02), M.dark); bezel.position.set(0, PH / 2, PD / 2 - .005); player.add(bezel);
  const vfdCanvas = document.createElement('canvas'); vfdCanvas.width = 1024; vfdCanvas.height = 192;
  const vfdTex = new THREE.CanvasTexture(vfdCanvas); vfdTex.colorSpace = THREE.SRGBColorSpace;
  const vfd = new THREE.Mesh(new THREE.PlaneGeometry(1.82, .3), new THREE.MeshBasicMaterial({ map: vfdTex, toneMapped: false }));
  vfd.position.set(0, PH / 2, PD / 2 + .022); player.add(vfd);
  const btnLeds = [];
  [-1.62, -1.38, -1.14].forEach((x, i) => {
    const b = mesh(new THREE.CylinderGeometry(.075, .075, .05, 32), M.chrome); b.rotation.x = Math.PI / 2; b.position.set(x, PH / 2 - .02, PD / 2 + .01); player.add(b);
    const l = new THREE.Mesh(new THREE.CircleGeometry(.022, 16), new THREE.MeshBasicMaterial({ color: [0xffd86b, 0x7ff7e8, 0xff8ad0][i], toneMapped: false }));
    l.position.set(x, PH / 2 + .1, PD / 2 + .002); player.add(l); btnLeds.push(l);
  });
  const knob = new THREE.Group(); knob.position.set(1.42, PH / 2, PD / 2 + .02); player.add(knob);
  const knobBody = mesh(new THREE.CylinderGeometry(.2, .21, .12, 48), M.chrome); knobBody.rotation.x = Math.PI / 2; knob.add(knobBody);
  const knobMark = new THREE.Mesh(new THREE.PlaneGeometry(.03, .12), new THREE.MeshBasicMaterial({ color: 0xffd86b, toneMapped: false }));
  knobMark.position.set(0, .08, .061); knob.add(knobMark);
  // brand print on the top plate
  const brandTex = canvasTex(1024, 160, () => {});
  const brand = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .25), new THREE.MeshStandardMaterial({ map: brandTex, transparent: true, metalness: .6, roughness: .3 }));
  brand.rotation.x = -Math.PI / 2; brand.position.set(0, topY + .004, 1.05); player.add(brand);
  function drawBrand() {
    const g = brandTex.image.getContext('2d'); g.clearRect(0, 0, 1024, 160);
    g.fillStyle = '#e9eef6'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '96px VBBrush, "Segoe Print", cursive'; g.fillText('ViewBook', 420, 84);
    g.font = '600 44px system-ui, sans-serif'; g.fillStyle = '#ffd86b'; g.fillText('by A04', 720, 92);
    brandTex.needsUpdate = true;
  }
  drawBrand();
  new FontFace('VBBrush', 'url(fonts/caveat-brush.woff2)').load().then(f => { document.fonts.add(f); drawBrand(); }).catch(() => {});

  /* ---------- acrylic rack + cases ---------- */
  const rack = new THREE.Group(); scene.add(rack);
  const CW = 1.4, CH = 1.31, CT = .11, PITCH = .3, RISE = .165, TILT = -.24, FRONT_Z = 1.05;
  const LANE_X = [-.8, .8];
  const SLOTS = Math.max(...[...document.querySelectorAll('.cd-rack .cd-bin')].map(b => b.querySelectorAll('.disc').length));
  const BACK_Z = FRONT_Z - (SLOTS - 1) * PITCH - .4;
  const rackBase = mesh(box(3.5, .1, 1.45 - BACK_Z, .04), M.acrylicEdge, false, true); rackBase.position.set(0, .05, (1.45 + BACK_Z) / 2); rack.add(rackBase);
  const sideShape = new THREE.Shape();
  [[-1.45, .1], [-1.45, .55], [-.9, .62], [-BACK_Z, .1 + (SLOTS - 1) * RISE + .58], [-BACK_Z, .1]].forEach(([x, y], i) => (i ? sideShape.lineTo(x, y) : sideShape.moveTo(x, y)));
  const sideGeo = new THREE.ExtrudeGeometry(sideShape, { depth: .05, bevelEnabled: true, bevelThickness: .01, bevelSize: .01, bevelSegments: 2 });
  for (const x of [-1.72, 0, 1.72]) {
    const wall = mesh(sideGeo, M.acrylic, false, false); wall.rotation.y = Math.PI / 2; wall.position.set(x + .025, 0, 0); rack.add(wall);
  }
  for (let i = 0; i < SLOTS; i++) for (const lx of LANE_X) {
    const step = mesh(box(1.58, .03, .27, .01), M.acrylic, false, true);
    step.position.set(lx, .1 + i * RISE + .02, FRONT_Z - i * PITCH); rack.add(step);
  }
  const strip = mesh(box(3.4, .035, .035, .012), M.ledStrip, false, false); strip.position.set(0, .07, 1.43); rack.add(strip);
  const stripLight = new THREE.PointLight(0xffd86b, 2, 3.2, 2); stripLight.position.set(0, .25, 1.8); rack.add(stripLight);
  const glowLight = new THREE.PointLight(0x9ad8ff, 0, 4, 2); glowLight.position.set(0, 1.2, 0); player.add(glowLight);

  const caseGeo = box(CW, CH, CT, .03);
  caseGeo.translate(0, CH / 2, 0);
  const cases = {};
  const keyOrder = cards.map(c => c.dataset.key);
  cards.forEach(card => {
    const k = card.dataset.key;
    const bin = card.parentElement;
    const lane = [...bin.parentElement.children].indexOf(bin);
    const siblings = [...bin.querySelectorAll('.disc')];
    const slot = siblings.length - 1 - siblings.indexOf(card); // last in DOM = front
    const src = k === 'members' ? 'pages/sleeve-members.webp' : k === 'reflection' ? 'pages/sleeve-reflection.webp' : card.querySelector('img')?.getAttribute('src');
    const art = texLoader.load(src);
    art.colorSpace = THREE.SRGBColorSpace; art.anisotropy = maxAniso;
    art.offset.set(0, .003); art.repeat.set(1, .797); // crop the transparent top of the sleeve image
    const artMat = new THREE.MeshPhysicalMaterial({ map: art, roughness: .5, clearcoat: .6, clearcoatRoughness: .12, envMapIntensity: .35 });
    const holder = new THREE.Group();
    holder.position.set(LANE_X[lane], .1 + slot * RISE + .035, FRONT_Z - slot * PITCH);
    holder.rotation.x = TILT;
    const lifter = new THREE.Group(); holder.add(lifter);
    const shell = mesh(caseGeo, [M.casePlastic, M.casePlastic, M.casePlastic, M.casePlastic, artMat, M.casePlastic]);
    lifter.add(shell);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.9, CH * 1.9), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.position.set(0, CH / 2, -.08); lifter.add(glow);
    const disc = makeDisc(k === 'members' ? discGold : M.disc);
    const baseY = CH - .27;
    disc.position.set(0, baseY, 0); lifter.add(disc);
    rack.add(holder);
    const c = { key: k, card, holder, lifter, shell, disc, glow, baseY, lift: 0, extra: 0, locked: false, inSleeve: true, drop: 0 };
    shell.userData.caseKey = k; disc.traverse(o => { o.userData.caseKey = k; });
    cases[k] = c;
  });
  const pickables = Object.values(cases).flatMap(c => [c.shell, ...c.disc.children]);
  const playerPick = [];
  player.traverse(o => o.isMesh && playerPick.push(o));

  function setLift(c, l) {
    c.lift = l;
    c.lifter.position.set(0, .45 * l + c.drop, .2 * l);
    c.lifter.rotation.x = .14 * l;
    if (c.inSleeve) c.disc.position.y = c.baseY + .3 * l + c.extra;
    c.glow.material.opacity = l * .85;
  }


  /* ---------- put the player and rack on the desk ---------- */
  player.position.set(2.7, DESK_Y, -15.6); player.rotation.y = -.06;
  rack.position.set(8.5, DESK_Y, -16.05); rack.rotation.y = -.24;
  const rackLight = new THREE.PointLight(0xffe08a, 0, 9, 1.6); rackLight.position.set(0, 3.4, 2.2); rack.add(rackLight);
  const roomPick = [];
  rack.traverse(o => o.isMesh && roomPick.push(o));
  player.traverse(o => o.isMesh && roomPick.push(o));
  monitor.traverse(o => o.isMesh && roomPick.push(o));

  /* ---------- camera views ---------- */
  const views = {};
  const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3();
  let view = 'room', pose = 'room', flying = false;
  const tmpBox = new THREE.Box3();
  function fit(boxIn, dir, { top = .9, margin = .96, bottom = -.96, minD = 2 } = {}) {
    const target = boxIn.getCenter(new THREE.Vector3());
    const pts = [];
    for (const x of [boxIn.min.x, boxIn.max.x]) for (const y of [boxIn.min.y, boxIn.max.y]) for (const z of [boxIn.min.z, boxIn.max.z]) pts.push(new THREE.Vector3(x, y, z));
    let lo = minD, hi = 300;
    for (let i = 0; i < 32; i++) {
      const d = (lo + hi) / 2;
      camera.position.copy(target).addScaledVector(dir, d); camera.lookAt(target); camera.updateMatrixWorld();
      const ok = pts.every(p => { const v = p.clone().project(camera); return Math.abs(v.x) < margin && v.y < top && v.y > bottom && v.z < 1; });
      ok ? (hi = d) : (lo = d);
    }
    return { pos: target.clone().addScaledVector(dir, hi), target };
  }
  function computeViews() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < .9 ? 40 : 30;
    camera.updateProjectionMatrix();
    scene.updateMatrixWorld(true);
    const reserve = (heading.getBoundingClientRect().bottom || 80) + 8;
    const topNdc = 1 - 2 * reserve / h;
    const portrait = w / h < .9;
    // whole room, isometric-ish
    tmpBox.set(new THREE.Vector3(-ROOM - WT, -1.6, -ROOM - WT), new THREE.Vector3(ROOM, WALL_H, ROOM));
    const roomTop = 1 - 2 * (portrait ? 70 : 64) / h;
    const strip = document.querySelector('.course-strip');
    const stripTop = strip && strip.getClientRects().length ? strip.getBoundingClientRect().top : h - (portrait ? 90 : 70);
    const roomBottom = -1 + 2 * (h - stripTop + 10) / h;
    views.room = fit(tmpBox, new THREE.Vector3(1, portrait ? 1 : .82, 1).normalize(), { top: roomTop, bottom: portrait ? Math.max(roomBottom, -.75) : roomBottom });
    // the desk: player + rack
    tmpBox.makeEmpty().expandByObject(player).expandByObject(rack);
    tmpBox.max.y += .6;
    views.desk = fit(tmpBox, new THREE.Vector3(.12, portrait ? .95 : .62, 1).normalize(), { top: topNdc - .02, margin: portrait ? .98 : .9, bottom: -.9 });
    if (portrait) { // phones: get close to the rack so each CD is easy to tap
      tmpBox.makeEmpty().expandByObject(rack); tmpBox.max.y += .5;
      views.rack = fit(tmpBox, new THREE.Vector3(-.08, .62, 1).normalize(), { top: topNdc - .04, margin: .9, bottom: -.55 });
    } else views.rack = views.desk;
    // the monitor screen, almost filling the view
    screen.updateWorldMatrix(true, false);
    tmpBox.makeEmpty();
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tmpBox.expandByPoint(new THREE.Vector3(x * SW / 2, y * SH / 2, 0).applyMatrix4(screen.matrixWorld));
    views.monitor = fit(tmpBox, new THREE.Vector3(0, .02, 1).normalize(), { top: .9, margin: .94, bottom: -.9, minD: 1 });
    key.target.position.set(0, 0, -4);
  }
  function setView(name) {
    view = name === 'desk' ? 'rack' : name;
    body.classList.toggle('view-room', name === 'room');
    body.classList.toggle('view-rack', name === 'rack' || name === 'desk');
    body.classList.toggle('view-monitor', name === 'monitor');
  }
  function flyTo(name, ms = 750) {
    const from = { pos: camPos.clone(), target: camTarget.clone() }, to = views[name];
    setView(name); pose = name;
    flying = true;
    return tween(ms, k => {
      camPos.lerpVectors(from.pos, to.pos, k);
      camTarget.lerpVectors(from.target, to.target, k);
      // a gentle arc so the move feels like a camera on a crane
      camPos.y += Math.sin(k * Math.PI) * (name === 'monitor' ? .4 : 1.8);
    }).then(() => { flying = false; });
  }

  /* ---------- tweens ---------- */
  const tweens = new Set();
  let instant = false;
  const tween = (ms, fn, e = ease.inOut) => new Promise(res => {
    if (instant || ms <= 0) { fn(1); res(); return; }
    tweens.add({ t0: performance.now(), ms, fn, e, res });
  });
  const wait = ms => (instant ? Promise.resolve() : new Promise(r => setTimeout(r, ms)));
  function runTweens(now) {
    for (const t of tweens) {
      const k = clamp01((now - t.t0) / t.ms);
      t.fn(t.e(k));
      if (k >= 1) { tweens.delete(t); t.res(); }
    }
  }


  /* ---------- state ---------- */
  let lidAngle = 0, spinSpeed = 0, spinTarget = 0, flare = 0, dropTarget = 0, roomHover = false;
  let hoverKey = null, previewKey = null, focusKey = null, dragKey = null, loadedKey = null;
  let vfdMode = 'idle', vfdText = 'VIEWBOOK BY A04  ·  CHOOSE A CD';
  const busy = () => flying || (window.VBPlayer ? window.VBPlayer.busy : false);
  const labelOf = k => cases[k].card.getAttribute('aria-label');
  function setTopic(k) { topic.textContent = k ? labelOf(k) : ''; }
  function setLid(a) { lidAngle = a; lidHinge.rotation.x = a; }
  function setVFD(mode, text) { vfdMode = mode; vfdText = text; }

  const tmpV = new THREE.Vector3();
  function toScreen(obj, offset = new THREE.Vector3()) {
    obj.updateWorldMatrix(true, false);
    tmpV.copy(offset).applyMatrix4(obj.matrixWorld).project(camera);
    return { x: (tmpV.x + 1) / 2 * innerWidth, y: (1 - tmpV.y) / 2 * innerHeight };
  }
  function screenRect() {
    const xs = [], ys = [];
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const p = toScreen(screen, new THREE.Vector3(x * SW / 2, y * SH / 2, 0)); xs.push(p.x); ys.push(p.y);
    }
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  }

  /* ---------- insert / eject choreography ---------- */
  const qFlat = new THREE.Quaternion();
  function platterPose() {
    platter.updateWorldMatrix(true, false);
    const p = new THREE.Vector3(0, .028, 0).applyMatrix4(platter.matrixWorld);
    const q = new THREE.Quaternion();
    platter.getWorldQuaternion(q);
    q.multiply(qFlat.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
    return { p, q };
  }
  function bez(a, c, b, k) {
    const u = 1 - k;
    return new THREE.Vector3(u * u * a.x + 2 * u * k * c.x + k * k * b.x, u * u * a.y + 2 * u * k * c.y + k * k * b.y, u * u * a.z + 2 * u * k * c.z + k * k * b.z);
  }
  async function flight(disc, p0, q0, p1, q1, ms, arc = 1.7) {
    const ctrl = p0.clone().lerp(p1, .5); ctrl.y = Math.max(p0.y, p1.y) + arc;
    const qSpin = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1);
    await tween(ms, k => {
      disc.position.copy(bez(p0, ctrl, p1, k));
      disc.quaternion.slerpQuaternions(q0, q1, k).multiply(qSpin.setFromAxisAngle(zAxis, Math.sin(k * Math.PI) * 2.2));
    });
  }
  const slideTextures = {};
  function loadSlide(src) {
    if (!slideTextures[src]) slideTextures[src] = texLoader.loadAsync(src).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t; }).catch(() => null);
    return slideTextures[src];
  }

  async function insert(key, opts = {}) {
    instant = !!opts.instant || reduce.matches;
    const c = cases[key];
    if (!c || !c.inSleeve) { instant = false; return; }
    const slide = loadSlide(c.card.dataset.image);
    if (view !== 'rack') await flyTo('rack', 650);
    if (views.desk !== views.rack) await flyTo('desk', 420);
    c.locked = true; previewKey = null; setTopic(null);
    setVFD('load', 'LOADING  ' + labelOf(key).toUpperCase());
    const startLift = c.lift;
    await Promise.all([
      tween(180, k => setLift(c, lerp(startLift, 1, k))),
      tween(250, k => setLid(lerp(lidAngle, -1.28, k)))
    ]);
    await tween(170, k => { c.extra = k * 1.05; setLift(c, 1); });
    scene.attach(c.disc); c.inSleeve = false;
    const p0 = c.disc.position.clone(), q0 = c.disc.quaternion.clone();
    const { p: p1, q: q1 } = platterPose();
    const above = p1.clone(); above.y += .95;
    tween(240, k => setLift(c, 1 - k)).then(() => { c.extra = 0; c.locked = false; });
    await flight(c.disc, p0, q0, above, q1, 440);
    await tween(190, k => c.disc.position.lerpVectors(above, p1, k), ease.out);
    platter.attach(c.disc);
    c.disc.position.set(0, .028, 0); c.disc.rotation.set(-Math.PI / 2, 0, 0);
    loadedKey = key; spinTarget = 10; flare = 1;
    tween(240, k => setLid(lerp(-1.28, 0, k)), ease.out);
    setVFD('play', labelOf(key).toUpperCase());
    const tex = await slide;
    screenMat.map = tex || idleScreen; screenMat.needsUpdate = true;
    await flyTo('monitor', 800);
    instant = false;
  }

  async function eject(key, opts = {}) {
    instant = !!opts.instant || reduce.matches;
    const c = cases[key];
    if (!c || c.inSleeve) { instant = false; return; }
    if (pose !== 'desk' && pose !== 'rack') await flyTo('desk', 700);
    screenMat.map = idleScreen; screenMat.needsUpdate = true;
    setVFD('load', 'EJECT');
    spinTarget = 0;
    await tween(220, k => setLid(lerp(lidAngle, -1.28, k)));
    const disc = c.disc;
    scene.attach(disc);
    const p0 = disc.position.clone();
    const up = p0.clone(); up.y += .8;
    await tween(140, k => disc.position.lerpVectors(p0, up, k), ease.out);
    c.locked = true;
    const saveLift = c.lift; setLift(c, 1); c.lifter.updateWorldMatrix(true, false);
    const p1 = new THREE.Vector3(0, c.baseY + .3 + 1.05, 0).applyMatrix4(c.lifter.matrixWorld);
    const q1 = new THREE.Quaternion(); c.lifter.getWorldQuaternion(q1);
    setLift(c, saveLift);
    tween(200, k => setLift(c, lerp(saveLift, 1, k)));
    await flight(disc, up, disc.quaternion.clone(), p1, q1, 420, 1.2);
    c.lifter.attach(disc); c.inSleeve = true;
    disc.rotation.set(0, 0, 0);
    loadedKey = null;
    tween(240, k => setLid(lerp(-1.28, 0, k)), ease.out);
    c.extra = 1.05;
    await tween(170, k => { c.extra = 1.05 * (1 - k); setLift(c, 1); });
    await tween(190, k => setLift(c, 1 - k));
    c.extra = 0; c.locked = false;
    setVFD('idle', 'VIEWBOOK BY A04  ·  CHOOSE A CD');
    if (pose !== 'rack') await flyTo('rack', 400);
    const s = toScreen(c.lifter, new THREE.Vector3(0, CH / 2, 0));
    document.dispatchEvent(new CustomEvent('vb:returned', { detail: { card: c.card, x: s.x, y: s.y } }));
    instant = false;
  }

  /* ---------- pointer interaction ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hit(e, list = pickables) {
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(list, false)[0];
    return h ? h.object.userData.caseKey || 'player' : null;
  }
  const insertKey = k => window.VBPlayer?.insertKey(k);
  const goRack = () => { if (!busy() && view === 'room') { hint.classList.remove('show'); flyTo('rack'); } };
  const goRoom = () => { if (!busy() && view === 'rack') { previewKey = hoverKey = null; flyTo('room'); } };
  let press = null;
  const pointer = { x: 0, y: 0 };
  canvas.addEventListener('pointerdown', e => {
    if (document.activeElement && document.activeElement.matches('.disc')) document.activeElement.blur();
    if (busy()) return;
    const k = view === 'rack' ? hit(e) : null;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, key: k, moved: false, touch: e.pointerType !== 'mouse' };
    if (k && !press.touch) dragKey = k;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = e.clientY / innerHeight * 2 - 1;
    if (busy()) { canvas.style.cursor = ''; return; }
    if (view === 'room') {
      roomHover = e.pointerType === 'mouse' && !!hit(e, roomPick);
      canvas.style.cursor = roomHover ? 'pointer' : '';
      return;
    }
    if (press && press.id === e.pointerId) {
      if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) press.moved = true;
      if (press.moved && press.touch) {
        const k = hit(e);
        if (k && k !== 'player' && k !== previewKey) { previewKey = k; setTopic(k); }
      }
      if (press.moved && dragKey) {
        dropTarget = hit(e, playerPick) === 'player' ? 1 : .35;
        setVFD('drop', dropTarget > .5 ? 'RELEASE TO PLAY' : 'DROP ON THE PLAYER');
      }
      return;
    }
    if (e.pointerType === 'mouse') {
      const k = hit(e);
      if (k !== hoverKey) { hoverKey = k; setTopic(k); }
      canvas.style.cursor = k ? 'pointer' : '';
    }
  });
  function endPress(e) {
    if (!press || press.id !== e.pointerId) return;
    const p = press; press = null;
    const wasDrag = dragKey && p.moved;
    const dk = dragKey; dragKey = null; dropTarget = 0;
    if (vfdMode === 'drop') setVFD('idle', 'VIEWBOOK BY A04  ·  CHOOSE A CD');
    if (e.type === 'pointercancel' || busy()) return;
    if (view === 'room') {
      if (!p.moved && hit(e, roomPick)) goRack();
      return;
    }
    if (wasDrag) { if (hit(e, playerPick) === 'player') insertKey(dk); return; }
    const k = hit(e);
    if (p.touch) {
      if (p.moved) return;
      if (k && k !== 'player') {
        if (previewKey === k) insertKey(k);
        else { previewKey = k; setTopic(k); }
      } else { previewKey = null; setTopic(null); }
    } else if (k && k !== 'player' && k === p.key) insertKey(k);
  }
  canvas.addEventListener('pointerup', endPress);
  canvas.addEventListener('pointercancel', endPress);
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !press) { hoverKey = null; roomHover = false; setTopic(null); } });
  cards.forEach(card => {
    card.addEventListener('focus', () => { focusKey = card.dataset.key; if (view === 'room' && !busy()) flyTo('rack'); });
    card.addEventListener('blur', () => { if (focusKey === card.dataset.key) focusKey = null; });
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !dialog.open && view === 'rack') goRoom(); });

  /* ---------- on-screen helpers: arrow hint + back button ---------- */
  const hint = document.createElement('button');
  hint.type = 'button'; hint.className = 'pick-hint';
  hint.setAttribute('aria-label', 'Pick a CD from the rack');
  hint.innerHTML = '<span>Pick a CD here</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v15M5.5 12.5 12 19l6.5-6.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  studio.append(hint);
  hint.addEventListener('click', goRack);
  const back = document.createElement('button');
  back.type = 'button'; back.id = 'room-back';
  back.innerHTML = '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 11.5 12 4l8.5 7.5M6 10v9.5h4.5V14h3v5.5H18V10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Room view</span>';
  studio.append(back);
  back.addEventListener('click', goRoom);

  /* ---------- intro: a crane shot into the room ---------- */
  function intro() {
    if (reduce.matches) return;
    const to = views.room;
    const from = { pos: to.target.clone().add(to.pos.clone().sub(to.target).multiplyScalar(1.9).applyAxisAngle(new THREE.Vector3(0, 1, 0), -.7)), target: to.target.clone() };
    from.pos.y += 18;
    camPos.copy(from.pos); camTarget.copy(from.target);
    flying = true;
    tween(2300, k => { camPos.lerpVectors(from.pos, to.pos, k); camTarget.lerpVectors(from.target, to.target, k); }, ease.out).then(() => { flying = false; });
  }
  document.querySelector('.about-next').addEventListener('click', () => { computeViews(); });

  /* ---------- VFD ---------- */
  const vg = vfdCanvas.getContext('2d');
  let vfdLast = 0, marquee = 0;
  function drawVFD(t) {
    if (t - vfdLast < 66) return; vfdLast = t;
    const lv = levels(), W = 1024, H = 192;
    vg.fillStyle = '#020b0b'; vg.fillRect(0, 0, W, H);
    vg.fillStyle = 'rgba(127,247,232,.05)';
    for (let x = 0; x < W; x += 6) vg.fillRect(x, 0, 2, H);
    const showKey = vfdMode === 'idle' && (hoverKey || previewKey || focusKey);
    const text = showKey ? labelOf(showKey).toUpperCase() : vfdText;
    const icon = vfdMode === 'play' ? '▶ ' : vfdMode === 'load' ? '◉ ' : showKey ? '♪ ' : '';
    vg.save();
    vg.beginPath(); vg.rect(22, 0, 700, H); vg.clip();
    vg.font = 'bold 62px "Courier New", ui-monospace, monospace'; vg.textBaseline = 'middle';
    vg.shadowColor = '#5ff6ff'; vg.shadowBlur = 22; vg.fillStyle = '#9ffbf0';
    const full = icon + text, tw = vg.measureText(full).width;
    if (tw > 690) { marquee = (marquee + 4) % (tw + 120); vg.fillText(full, 28 - marquee, 98); vg.fillText(full, 28 - marquee + tw + 120, 98); }
    else { marquee = 0; vg.fillText(full, 28, 98); }
    vg.restore();
    // spectrum
    const n = 14;
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1);
      const base = p < .5 ? lerp(lv[0], lv[1], p * 2) : lerp(lv[1], lv[2], (p - .5) * 2);
      const v = clamp01(.08 + base * .85 + Math.sin(t * .012 + i * 1.7) * .12 * (lv[1] + .2));
      const segs = Math.round(v * 8);
      for (let s = 0; s < 8; s++) {
        vg.fillStyle = s < segs ? (s > 5 ? '#ffb86b' : '#9ffbf0') : 'rgba(127,247,232,.08)';
        vg.shadowColor = vg.fillStyle; vg.shadowBlur = s < segs ? 10 : 0;
        vg.fillRect(748 + i * 18, 162 - s * 17, 13, 12);
      }
    }
    vg.shadowBlur = 0;
    vfdTex.needsUpdate = true;
  }


  /* ---------- frame loop ---------- */
  const clock = new THREE.Clock();
  let openedAt = 0, firstFrame = true;
  const perf = { n: 0, sum: 0 };
  dialog.addEventListener('close', () => { openedAt = 0; });
  const hsl = new THREE.Color();
  const lookAt = new THREE.Vector3();
  function frame() {
    requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min(clock.getDelta(), .05);
    runTweens(now);
    if (document.hidden) return;
    const hidden = body.classList.contains('opening') || body.classList.contains('show-about');
    if (dialog.open && !dialog.classList.contains('closing')) { if (!openedAt) openedAt = now; if (now - openedAt > 900) return; }
    if (hidden && !firstFrame) return;
    const lv = levels(), t = now / 1000;

    // cases: hover / preview / focus lift (only when looking at the desk)
    const atDesk = view === 'rack' && !flying;
    const blink = view === 'room' && !busy() ? Math.pow(Math.sin(t * 3.4) * .5 + .5, 2) : 0;
    keyOrder.forEach(k => {
      const c = cases[k];
      if (c.locked) return;
      const want = atDesk && c.inSleeve && !busy() && (k === hoverKey || k === previewKey || k === focusKey || k === dragKey) ? 1 : 0;
      setLift(c, c.lift + (want - c.lift) * Math.min(1, dt * 12));
      if (blink || roomHover) c.glow.material.opacity = Math.max(c.glow.material.opacity, .2 + blink * .7 + (roomHover ? .4 : 0));
    });
    rackLight.intensity = blink * 26 + (roomHover ? 14 : 0);

    // the topic line mirrors the case that is up
    const shown = atDesk ? hoverKey || previewKey || dragKey || focusKey : null;
    const wantTopic = shown && !busy() ? labelOf(shown) : '';
    if (!busy() && topic.textContent !== wantTopic) topic.textContent = wantTopic;

    // player + room life
    spinSpeed += (spinTarget - spinSpeed) * Math.min(1, dt * 1.6);
    platter.rotation.y -= spinSpeed * dt;
    flare *= Math.pow(.25, dt);
    hsl.setHSL((t * .05) % 1, .85, .62).multiplyScalar(.6 + lv[0] * 1.6 + flare * 2.4 + dropTarget * 1.4 + (loadedKey ? .4 : 0));
    M.ledRing.color.copy(hsl);
    M.ledStrip.color.setHSL((t * .05 + .5) % 1, .8, .6).multiplyScalar(.7 + lv[0] * 1.8 + lv[3] * .8 + blink * 2);
    stripLight.color.copy(M.ledStrip.color).multiplyScalar(.5); stripLight.intensity = 1.2 + lv[0] * 3;
    glowLight.color.copy(hsl).multiplyScalar(.4); glowLight.intensity = (lv[0] * 3 + flare * 6 + dropTarget * 4);
    speakers.forEach(s => { s.position.y = lv[0] * .045 + lv[3] * .03; s.scale.setScalar(1 + lv[0] * .035); });
    knob.rotation.z = -.8 + lv[1] * 1.4;
    btnLeds.forEach((l, i) => { l.material.color.setHSL([.12, .48, .9][i], .9, .55).multiplyScalar(.6 + (i === 0 ? lv[3] : i === 1 ? lv[1] : lv[2]) * 2); });
    M.neon.color.setHSL(.44 + Math.sin(t * .3) * .04, .9, .7).multiplyScalar(.85 + lv[0] * .9);
    neonLights.forEach(l => { l.intensity = 10 + lv[0] * 14; });
    nicheLights.forEach((n, i) => n.material.color.setHSL(.8, .7, .12 + (i === 0 ? lv[0] : i === 1 ? lv[1] : lv[2]) * .2));
    screenGlow.intensity = screenMat.map === idleScreen ? 4 : 9;

    // camera: settled view + a little parallax / sway
    if (!flying && views[pose]) { camPos.lerp(views[pose].pos, Math.min(1, dt * 4)); camTarget.lerp(views[pose].target, Math.min(1, dt * 4)); }
    const sway = view === 'monitor' ? 0 : 1;
    const yaw = sway * (coarse ? Math.sin(t * .23) * .025 : pointer.x * .05);
    const pitch = sway * (coarse ? Math.sin(t * .17) * .012 : -pointer.y * .025);
    const off = camPos.clone().sub(camTarget).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    off.applyAxisAngle(new THREE.Vector3().crossVectors(off, new THREE.Vector3(0, 1, 0)).normalize(), pitch);
    camera.position.copy(camTarget).add(off);
    lookAt.copy(camTarget); camera.lookAt(lookAt);

    drawVFD(now);
    renderer.render(scene, camera);

    // arrow hint over the rack
    const showHint = view === 'room' && !flying && !busy() && !hidden;
    hint.classList.toggle('show', showHint);
    if (showHint) {
      const p = toScreen(rack, new THREE.Vector3(0, 2.9, .4));
      hint.style.left = p.x + 'px'; hint.style.top = p.y + 'px';
    }

    perf.n++; perf.sum += dt;
    if (perf.n >= 90) {
      const avg = perf.sum / perf.n; perf.n = 0; perf.sum = 0;
      if (avg > .034 && renderer.getPixelRatio() > 1) {
        renderer.setPixelRatio(Math.max(1, renderer.getPixelRatio() - .35));
        renderer.setSize(innerWidth, innerHeight, false);
      }
    }
    if (firstFrame) {
      firstFrame = false;
      body.classList.add('has-3d'); body.classList.remove('boot3d');
      requestAnimationFrame(() => {
        computeViews();
        if (!flying && !dialog.open) { camPos.copy(views[pose].pos); camTarget.copy(views[pose].target); }
        document.dispatchEvent(new CustomEvent('vb:3d-ready'));
      });
    }
  }

  /* ---------- public API for player.js / wow.js ---------- */
  window.VB3D = {
    active: true,
    insert, eject,
    trayPoint: () => toScreen(platter),
    screenRect,
    pointOf: k => toScreen(cases[k].lifter, new THREE.Vector3(0, CH / 2, 0)),
    view: () => view,
    goRack, goRoom
  };

  computeViews();
  addEventListener('resize', () => { computeViews(); });
  setView('room');
  camPos.copy(views.room.pos); camTarget.copy(views.room.target);
  // a disc may already be in the player (deep link handled by the 2D flow before 3D loaded)
  const away = cards.find(c => c.classList.contains('disc-away'));
  if (away) {
    const c = cases[away.dataset.key];
    platter.attach(c.disc); c.inSleeve = false;
    c.disc.position.set(0, .028, 0); c.disc.rotation.set(-Math.PI / 2, 0, 0);
    loadedKey = c.key; spinTarget = 10; setVFD('play', labelOf(c.key).toUpperCase());
    loadSlide(c.card.dataset.image).then(t => { if (t) { screenMat.map = t; screenMat.needsUpdate = true; } });
    setView('monitor'); pose = 'monitor'; camPos.copy(views.monitor.pos); camTarget.copy(views.monitor.target);
  } else if (body.classList.contains('opening')) {
    document.addEventListener('vb:cover-done', () => { computeViews(); intro(); }, { once: true });
  } else if (!body.classList.contains('show-about') && !cards.some(c => '#' + c.dataset.key === location.hash)) intro();
  document.fonts.load('40px VBBrush').then(drawIdleScreen).catch(() => {});
  frame();
}
