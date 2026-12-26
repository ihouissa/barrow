import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const W = 1200, H = 900;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (a, b) => a + rnd() * (b - a);

// ---------- surfaces ----------
function surface(size, paint, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
}
const speckle = (g, s, n, dark, light, r = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = rnd() < 0.5 ? dark : light; g.fillRect(rnd() * s, rnd() * s, rnd() * r + 0.4, rnd() * r + 0.4); } };
const blotch = (g, s, n, colour, max) => { for (let i = 0; i < n; i++) { const x = rnd() * s, y = rnd() * s, r = between(max / 5, max); const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, colour); f.addColorStop(1, 'transparent'); g.fillStyle = f; g.fillRect(x - r, y - r, 2 * r, 2 * r); } };
const concrete = (base = '#a5a59f', repeat) => surface(1024, (g, s) => { g.fillStyle = base; g.fillRect(0, 0, s, s); blotch(g, s, 60, 'rgba(60,60,55,.16)', 240); blotch(g, s, 50, 'rgba(235,235,225,.15)', 200); speckle(g, s, 26000, 'rgba(40,40,40,.13)', 'rgba(255,255,255,.12)'); }, repeat);
const dirt = (repeat) => surface(1024, (g, s) => { g.fillStyle = '#7d6a52'; g.fillRect(0, 0, s, s); blotch(g, s, 90, 'rgba(50,38,25,.3)', 200); blotch(g, s, 50, 'rgba(190,170,140,.25)', 160); speckle(g, s, 30000, 'rgba(40,30,20,.35)', 'rgba(210,195,170,.3)', 5); }, repeat);
const timber = (base = '#c39a62', repeat) => surface(512, (g, s) => { g.fillStyle = base; g.fillRect(0, 0, s, s); for (let i = 0; i < 150; i++) { g.strokeStyle = `rgba(${rnd() < 0.5 ? '95,60,25' : '235,205,150'},${between(0.05, 0.22)})`; g.lineWidth = between(0.5, 3); const y = rnd() * s; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s / 3, y + between(-9, 9), (2 * s) / 3, y + between(-9, 9), s, y); g.stroke(); } blotch(g, s, 3, 'rgba(80,45,15,.5)', 18); }, repeat);
const mat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
const M = {
  concrete: (b, r) => { const t = concrete(b, r); return mat({ map: t, bumpMap: t, bumpScale: 1.2 }); },
  dirt: (r) => { const t = dirt(r); return mat({ map: t, bumpMap: t, bumpScale: 5, roughness: 1 }); },
  timber: (b, r) => mat({ map: timber(b, r), roughness: 0.8 }),
  ply: (r) => mat({ map: timber('#6e3f2a', r), roughness: 0.45 }),
  steel: mat({ color: '#a9b0b3', metalness: 0.75, roughness: 0.42 }), rust: mat({ color: '#7d4a2f', metalness: 0.35, roughness: 0.75 }), dark: mat({ color: '#2a2d2f', roughness: 0.6 }),
  white: mat({ color: '#e9e8e3', roughness: 0.85 }), board: mat({ color: '#d8d6cf' }), paper: mat({ color: '#b9ad97' }), blue: mat({ color: '#2f5f9a', roughness: 0.5 }), orange: mat({ color: '#e0661c', roughness: 0.55 }),
  green: mat({ color: '#2f6a4d', roughness: 0.5 }), rubber: mat({ color: '#1b1b1b', roughness: 0.95 }), glass: mat({ color: '#27343b', roughness: 0.1, metalness: 0.4 }), red: mat({ color: '#a83226', roughness: 0.5 }),
};

// ---------- shapes ----------
let scene, camera, sun;
const put = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
const box = (w, h, d, m, ...at) => put(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), ...at);
const rod = (r, l, m, ...at) => put(new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 14), m), ...at);
const Q = Math.PI / 2;
/** A round bar from a to b. */
const bar = (r, a, b, m) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); const x = rod(r, A.distanceTo(B), m, 0, 0, 0); x.position.copy(A).add(B).multiplyScalar(0.5); x.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); return x; };
const ground = (m, w = 60, d = 60) => { const g = put(new THREE.Mesh(new THREE.PlaneGeometry(w, d), m), 0, 0, 0, -Q); g.castShadow = false; return g; };
const cable = (pts, r, m) => put(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 160, r, 8), m), 0, 0, 0);
const puddle = (w, d, x, z, y = 0.012) => { const s = new THREE.Shape(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2, k = 1 + 0.14 * Math.sin(3 * a + 1) + 0.09 * Math.sin(5 * a); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * w * k, Math.sin(a) * d * k); } const p = put(new THREE.Mesh(new THREE.ShapeGeometry(s, 40), mat({ color: '#4c5251', roughness: 0.04, metalness: 0.55, transparent: true, opacity: 0.82 })), x, y, z, -Q); p.castShadow = false; return p; };
const outdoors = (o = {}) => { scene.background = new THREE.Color(o.sky ?? '#c4d3dc'); scene.fog = new THREE.Fog(o.sky ?? '#c4d3dc', o.near ?? 25, o.far ?? 80); sun.intensity = o.sun ?? 3.4; sun.position.set(...(o.from ?? [9, 13, 7])); };
const indoors = (from = [4, 6, 5], power = 2.2) => { scene.background = new THREE.Color('#4a4d4c'); sun.intensity = power; sun.position.set(...from); };
const look = (from, to, fov = 52) => { camera.position.set(...from); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...to); };
const studs = (n, x0, z, h, m, gap = 0.6) => { for (let i = 0; i < n; i++) box(0.09, h, 0.045, m, x0 + i * gap, h / 2, z, 0, Q); };
const farBuildings = () => { for (let i = 0; i < 9; i++) box(between(5, 10), between(5, 15), 6, mat({ color: ['#9aa4a8', '#a89f94', '#8f9a97'][i % 3] }), -34 + i * 9, 4, -36 - between(0, 8)); };

const S = {
  rebar() {
    outdoors(); ground(M.ply([10, 10])); farBuildings();
    for (let i = -22; i <= 22; i++) { bar(0.02, [i * 0.25, 0.12, -9], [i * 0.25, 0.12, 5], M.rust); }
    for (let i = -34; i <= 18; i++) bar(0.02, [-6, 0.16, i * 0.25], [6, 0.16, i * 0.25], M.rust);
    for (let i = 0; i < 40; i++) rod(0.05, 0.11, M.dark, between(-5, 5), 0.055, between(-7, 3));
    box(13, 0.42, 0.06, M.timber('#c8a570', [6, 1]), 0, 0.21, -9.2); box(0.06, 0.42, 15, M.timber('#c8a570', [6, 1]), -6.1, 0.21, -2); 
    for (let x = -5; x <= 5; x += 2.5) for (let k = 0; k < 6; k++) bar(0.02, [x + (k % 3) * 0.13, 0, -8.2 - Math.floor(k / 3) * 0.3], [x + (k % 3) * 0.13, 1.5, -8.2 - Math.floor(k / 3) * 0.3], M.rust);
    look([2.6, 1.75, 5.2], [-0.8, 0.1, -3.2], 56);
  },
  slab() {
    outdoors({ sky: '#d5dbdd', sun: 2.4 }); ground(M.concrete('#b4b4ae', [5, 5])); farBuildings();
    for (let i = 0; i < 3; i++) { const p = box(5.6, 0.01, 7, mat({ color: '#e3e8e8', roughness: 0.25, transparent: true, opacity: 0.6 }), -5.4 + i * 5.4, 0.014 + i * 0.004, -5.5); p.castShadow = false; }
    for (let x = -8; x <= 8; x += 4) { box(0.12, 0.05, 1.6, M.timber(), x, 0.05, -3, 0, 0.2); for (let k = 0; k < 6; k++) bar(0.02, [x + (k % 3) * 0.14, 0, -10 - Math.floor(k / 3) * 0.3], [x + (k % 3) * 0.14, 1.3, -10 - Math.floor(k / 3) * 0.3], M.rust); }
    for (let x = -9; x <= 9; x += 2.2) bar(0.028, [x, 0, -11], [x, 1.1, -11], M.steel); bar(0.028, [-11, 1.08, -11], [11, 1.08, -11], M.steel); bar(0.028, [-11, 0.55, -11], [11, 0.55, -11], M.steel);
    look([-3.4, 1.7, 4.8], [0.9, 0.35, -5], 55);
  },
  'open-edge'() { stair(false); }, 'rail-fixed'() { stair(true); },
  'board-stack'() {
    indoors([3, 6, 6]); ground(M.concrete('#96968f', [3, 3])); box(14, 3.2, 0.2, M.concrete('#a9a9a2', [3, 1]), 0, 1.6, -2.6);
    for (const x of [-1, 0, 1]) box(0.1, 0.1, 1.25, M.timber(), x, 0.05, 0);
    for (let i = 0; i < 52; i++) box(2.4, 0.0125, 1.2, i % 9 ? M.board : M.paper, between(-0.012, 0.012), 0.11 + i * 0.0136, between(-0.012, 0.012));
    box(2.5, 0.012, 0.9, mat({ color: '#9fb9c4', roughness: 0.2, transparent: true, opacity: 0.55 }), 0.05, 0.83, -0.2); box(0.62, 0.3, 0.012, mat({ color: '#9fb9c4', roughness: 0.2, transparent: true, opacity: 0.5 }), -0.7, 0.68, 0.62);
    studs(6, 1.7, -2.3, 2.7, M.steel); box(3.4, 0.05, 0.1, M.steel, 3.2, 2.7, -2.3); box(0.5, 0.35, 0.4, M.paper, -2.1, 0.18, -1.2, 0, 0.4);
    look([-2.0, 1.55, 2.9], [0.3, 0.45, -0.3], 50);
  },
  'door-frame'() {
    indoors([-3, 5, 6], 2.4); ground(M.concrete('#96968f', [3, 3])); const t = M.timber('#cda671', [1, 4]);
    for (const x of [-2.6, -2.0, -1.4, -0.8, 0.75, 1.35, 1.95, 2.55]) box(0.045, 2.7, 0.09, t, x, 1.35, 0);
    for (const x of [-0.46, 0.41]) box(0.045, 2.1, 0.12, t, x, 1.05, 0.02); box(0.92, 0.09, 0.12, t, -0.02, 2.13, 0.02); box(5.4, 0.045, 0.09, t, 0, 2.72, 0); box(2.0, 0.045, 0.09, t, -1.55, 0.022, 0); box(2.0, 0.045, 0.09, t, 1.6, 0.022, 0);
    box(6, 2.9, 0.1, M.board, 0, 1.45, -2.6); const tape = box(0.95, 0.025, 0.004, mat({ color: '#f1cf3a', roughness: 0.4 }), -0.02, 1.22, 0.1); tape.castShadow = false; box(0.08, 0.075, 0.045, M.dark, 0.44, 1.21, 0.12);
    for (let i = 0; i < 24; i++) box(0.004, i % 5 ? 0.012 : 0.022, 0.001, M.dark, -0.46 + i * 0.037, 1.226, 0.104);
    look([0.42, 1.52, 1.75], [-0.05, 1.12, 0], 56);
  },
  formwork() {
    outdoors({ from: [12, 5, 9], sun: 3 }); ground(M.concrete('#96958e', [6, 6])); box(16, 0.05, 10, M.ply([8, 5]), 0, 3.05, -3);
    for (let z = -7; z <= 1.6; z += 0.6) box(16, 0.2, 0.07, mat({ color: '#d5a53a', roughness: 0.7 }), 0, 2.92, z); for (let x = -7; x <= 7; x += 2) box(0.09, 0.22, 10, mat({ color: '#d5a53a', roughness: 0.7 }), x, 2.72, -3);
    for (let x = -7; x <= 7; x += 2) for (let z = -7; z <= 1; z += 2) { rod(0.038, 1.6, M.orange, x, 0.8, z); rod(0.028, 1.2, M.steel, x, 2.05, z); rod(0.055, 0.09, M.steel, x, 1.58, z); box(0.16, 0.012, 0.16, M.steel, x, 0.006, z); box(0.16, 0.012, 0.16, M.steel, x, 2.6, z); }
    box(16, 0.35, 0.05, M.ply([8, 1]), 0, 3.2, 2); box(20, 3, 0.2, M.concrete('#8b8b85', [4, 1]), 0, 1.5, -9);
    look([-2.9, 1.6, 4.6], [1.2, 1.7, -3], 60);
  },
  scaffold() {
    outdoors({ from: [10, 12, 12] }); ground(M.dirt([8, 8])); box(20, 12, 4, M.concrete('#a9a9a3', [5, 3]), 0, 6, -4.4); for (let l = 0; l < 3; l++) for (let x = -8; x <= 8; x += 4) box(1.8, 1.7, 0.1, M.glass, x + 1, 2 + l * 3.2, -2.38);
    for (let x = -8; x <= 8; x += 2) for (const z of [-0.6, -1.8]) { bar(0.03, [x, 0, z], [x, 9.2, z], M.steel); box(0.2, 0.03, 0.2, M.timber(), x, 0.015, z); }
    for (const y of [2, 4, 6, 8]) { for (const z of [-0.6, -1.8]) for (const h of [0, 0.5, 1]) if (z === -0.6 || !h) bar(0.026, [-8.4, y + h, z], [8.4, y + h, z], M.steel); for (let x = -8; x <= 8; x += 2) bar(0.026, [x, y, -0.4], [x, y, -2], M.steel); for (let b = 0; b < 5; b++) box(17, 0.04, 0.22, M.timber('#b08a57', [8, 1]), 0, y + 0.05, -0.72 - b * 0.24); box(17, 0.16, 0.03, M.timber('#b08a57', [8, 1]), 0, y + 0.13, -0.62); }
    for (let x = -8; x < 8; x += 4) bar(0.026, [x, 0, -0.55], [x + 4, 8, -0.55], M.steel);
    box(0.16, 0.26, 0.012, mat({ color: '#2d9a5a' }), 0.06, 1.62, -0.54); 
    look([2.5, 1.65, 4.6], [-0.7, 3.4, -1], 62);
  },
  'basement-water'() {
    indoors([2, 5, 5], 1.6); ground(M.concrete('#6e6e68', [4, 4])); const w = M.concrete('#8c8c85', [4, 1]); box(18, 3.2, 0.3, w, 0, 1.6, -4); box(0.3, 3.2, 14, w, -5.5, 1.6, 0);
    const wet = box(3.6, 0.95, 0.01, mat({ color: '#3d3f3b', roughness: 0.25, transparent: true, opacity: 0.6 }), -1.6, 0.46, -3.84); wet.castShadow = false; for (let i = 0; i < 9; i++) box(between(0.03, 0.12), between(0.5, 1.5), 0.006, mat({ color: '#3a3c38', roughness: 0.2, transparent: true, opacity: 0.55 }), -3.2 + i * 0.4, 0.75, -3.835);
    puddle(4.2, 2.2, -1.6, -2.4); rod(0.17, 0.42, M.orange, 1.1, 0.21, -1.7); rod(0.19, 0.05, M.dark, 1.1, 0.03, -1.7); rod(0.12, 0.08, M.dark, 1.1, 0.46, -1.7);
    cable([[1.1, 0.42, -1.6], [1.6, 0.6, -1.3], [2.3, 0.07, -0.9], [3.2, 0.06, 0.4], [4.6, 0.06, 0.9]], 0.05, M.blue); cable([[1.1, 0.48, -1.8], [1.4, 0.9, -2.4], [2.2, 0.1, -3], [3.6, 0.03, -3.3]], 0.014, M.rubber);
    for (const x of [-4.4, 3.4]) rod(0.25, 3.2, M.concrete('#93938c', [1, 1]), x, 1.6, -1.6); look([1.5, 1.6, 3.4], [-0.7, 0.4, -2.8], 56);
  },
  'truck-gate'() {
    outdoors({ from: [-8, 10, 10] }); ground(M.dirt([8, 8])); farBuildings();
    for (let i = 0; i < 9; i++) if (i < 3 || i > 5) { const x = -10 + i * 2.5; for (const y of [0.1, 2]) bar(0.022, [x - 1.2, y, -1], [x + 1.2, y, -1], M.steel); for (const e of [-1.2, 1.2]) bar(0.022, [x + e, 0, -1], [x + e, 2, -1], M.steel); for (let k = 1; k < 16; k++) bar(0.006, [x - 1.2 + k * 0.15, 0.1, -1], [x - 1.2 + k * 0.15, 2, -1], M.steel); box(0.7, 0.13, 0.24, M.concrete('#8f8f88'), x + 1.25, 0.06, -1); }
    const y = 0.55; box(6.6, 0.22, 2.3, M.dark, 1.2, 0.85, 0.4); box(1.9, 1.75, 2.3, M.green, -2.9, 1.65, 0.4); box(0.05, 0.75, 2.0, M.glass, -3.87, 2.05, 0.4); box(0.9, 0.7, 0.04, M.glass, -3.05, 2.08, 1.56); box(0.08, 0.28, 2.3, M.dark, -3.9, 0.85, 0.4); box(0.05, 0.03, 0.2, M.dark, -2.5, 1.65, 1.57);
    for (const x of [-2.9, 2.4, 3.6]) for (const z of [1.42, -0.62]) { rod(0.5, 0.32, M.rubber, x, 0.5, z, Q); rod(0.24, 0.34, M.steel, x, 0.5, z, Q); }
    for (let l = 0; l < 6; l++) for (let b = 0; b < 9; b++) box(5.4, 0.13, 0.22, M.timber(['#cfa96f', '#c39a62', '#d6b47e'][(l + b) % 3], [5, 1]), 1.5 + (l % 2) * 0.05, 1.06 + l * 0.15, -0.58 + b * 0.245); for (const x of [-0.4, 1.5, 3.4]) box(0.06, 0.98, 2.26, M.red, x, 1.46, 0.4);
    void y; look([-5.2, 1.7, 6.6], [-0.2, 1.05, 0], 56);
  },
  'cable-puddle'() {
    indoors([1, 7, 4], 1.8); ground(M.concrete('#8b8b85', [3, 6])); for (const x of [-1.5, 1.5]) { for (let z = -8; z < 3; z += 0.6) box(0.09, 2.7, 0.045, M.steel, x, 1.35, z); box(0.1, 0.05, 12, M.steel, x, 0.025, -2.5); } box(0.04, 2.7, 6, M.board, -1.6, 1.35, -5); box(5, 2.7, 0.1, M.board, 0, 1.35, -8.5);
    puddle(0.95, 0.75, 0.05, -0.1); cable([[-1.45, 0.02, 1.2], [-0.9, 0.02, 0.4], [-0.2, 0.02, 0.35], [0.3, 0.02, -0.3], [0.9, 0.02, -0.1], [1.6, 0.02, -0.7]], 0.014, M.orange); cable([[-1.5, 0.02, -0.7], [-0.6, 0.02, -0.4], [0.1, 0.03, 0.05], [0.8, 0.02, 0.5], [1.5, 0.02, 0.6]], 0.013, M.blue);
    box(0.34, 0.06, 0.09, M.dark, 0.18, 0.045, -0.02, 0, 0.5); for (const d of [-0.1, 0, 0.1]) rod(0.025, 0.07, M.white, 0.18 + d * 0.88, 0.09, -0.02 - d * 0.48); cable([[0.27, 0.12, -0.07], [0.35, 0.22, -0.2], [0.7, 0.03, -0.6], [1.5, 0.02, -1.5]], 0.01, M.rubber);
    look([0.45, 1.5, 1.9], [0, 0, -0.35], 52);
  },
  honeycomb() {
    indoors([3, 5, 5], 2.5); ground(M.concrete('#8f8f88', [2, 2])); box(0.6, 3, 0.6, M.concrete('#adada6', [1, 2]), 0, 1.5, 0); box(10, 3, 0.2, M.concrete('#9a9a93', [3, 1]), 0, 1.5, -3);
    const hole = box(0.27, 0.22, 0.012, mat({ color: '#4d4a44', roughness: 1 }), 0.04, 0.24, 0.297); hole.castShadow = false;
    for (let i = 0; i < 420; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()); const st = put(new THREE.Mesh(new THREE.DodecahedronGeometry(between(0.007, 0.02), 0), mat({ color: ['#8d8a83', '#77736b', '#a19d94', '#696359'][i % 4] })), 0.04 + Math.cos(a) * r * 0.16, 0.24 + Math.sin(a) * r * 0.14, 0.3, rnd() * 3, rnd() * 3); st.scale.z = 0.7; }
    box(0.2, 0.014, 0.014, mat({ color: '#d4a02c' }), 0.04, 0.012, 0.42, 0, 0.1); look([0.42, 0.72, 1.35], [0.03, 0.34, 0], 46);
  },
};
function stair(fixed) {
  indoors([5, 7, 5], 2.6); const c = M.concrete('#a3a39c', [2, 2]);
  box(5, 0.25, 3, c, -1.4, 1.875, -1.5); box(12, 5.6, 0.2, M.concrete('#b0b0a9', [3, 2]), 0, 2.6, -3.1); box(0.2, 5.6, 7, M.concrete('#a6a69f', [2, 2]), -3.95, 2.6, 0); ground(M.concrete('#83837c', [4, 4]));
  for (let i = 0; i < 11; i++) box(0.3, 0.18, 1.3, c, 1.25 + i * 0.28, 1.9 - i * 0.18, -2.35);
  const T = M.timber('#cfa972', [3, 1]);
  if (fixed) { for (const x of [-3.5, -2.1, -0.7, 0.9]) bar(0.028, [x, 2, -0.08], [x, 3.15, -0.08], M.steel); for (const y of [3.05, 2.55]) bar(0.026, [-3.8, y, -0.08], [1.05, y, -0.08], M.steel); box(4.8, 0.16, 0.035, T, -1.4, 2.08, -0.05); for (const x of [-3.5, -2.1, -0.7, 0.9]) for (const y of [3.05, 2.55]) box(0.08, 0.08, 0.08, M.dark, x, y, -0.08); box(0.15, 0.24, 0.01, mat({ color: '#2d9a5a' }), -0.55, 2.72, -0.03); }
  else { for (const x of [-3.5, 0.9]) bar(0.028, [x, 2, -0.08], [x, 3.05, -0.08], M.steel); box(2.6, 0.09, 0.045, T, -1.9, 2.045, -1.5, 0, 0.35); box(2.4, 0.09, 0.045, T, -1.7, 2.045, -1.2, 0, 0.22); box(0.045, 2.05, 0.09, T, -3.55, 3.0, -2.6, 0, 0, 0.09); box(0.045, 2.05, 0.09, T, -3.35, 3.0, -2.7, 0, 0, 0.12); }
  look(fixed ? [1.5, 3.55, 2.7] : [1.75, 3.6, 2.6], [-1.15, 2.2, -1.1], 56);
}

window.SCENES = Object.keys(S);
const name = new URLSearchParams(location.search).get('scene') ?? 'rebar';
seed = 11 + window.SCENES.indexOf(name) * 97;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(52, W / H, 0.05, 120);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
sun = new THREE.DirectionalLight('#fff1dc', 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, far: 45 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3; scene.add(sun);
S[name](); renderer.render(scene, camera);

// A phone camera is never perfect: slight tilt, soft corners, grain.
const out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d');
g.translate(W / 2, H / 2); g.rotate(between(-0.018, 0.018)); g.scale(1.05, 1.05); g.drawImage(renderer.domElement, -W / 2, -H / 2); g.setTransform(1, 0, 0, 1, 0, 0);
const v = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.72); v.addColorStop(0, 'transparent'); v.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
const px = g.getImageData(0, 0, W, H); for (let i = 0; i < px.data.length; i += 4) { const n = (rnd() - 0.5) * 15; px.data[i] += n + 2; px.data[i + 1] += n; px.data[i + 2] += n - 3; } g.putImageData(px, 0, 0);
document.body.replaceChildren(out); window.PHOTO = out.toDataURL('image/jpeg', 0.86); document.title = 'ready';
