// The Untl landing film. One pinned stage; every shot is a pure function of the scroll offset t (0..1),
// so scrolling back plays it in reverse. Scrolling only sets a target: the scene glides to it, capped in speed.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';

export const PAGES = 11;
export const DAMPING = 0.5;
export const MAX_SPEED = 0.115;

const INK = 0x0a0a09;
const LAMP = 0xf2c98a;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const sine = (x) => 0.5 - Math.cos(Math.PI * x) / 2;
const outCubic = (x) => 1 - Math.pow(1 - x, 3);
const inOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const lerp = (a, b, k) => a + (b - a) * k;
/** 0 -> 1 across [a,b], hold, 1 -> 0 across [c,d]. */
const win = (t, [a, b, c, d]) => sine(seg(t, a, b)) * (1 - sine(seg(t, c, d)));

/** When each pinned caption is on screen: [starts in, fully in, starts out, gone]. */
export const CAPTIONS = {
  hero: [-1, -0.5, 0.03, 0.075],
  workaround: [0.1, 0.135, 0.245, 0.285],
  drift: [0.3, 0.335, 0.435, 0.475],
  end: [0.5, 0.535, 0.655, 0.695],
  extend: [0.725, 0.755, 0.805, 0.835],
  board: [0.85, 0.88, 0.92, 0.945],
  finale: [0.955, 0.985, 5, 6],
};

const PHASE = {
  rise: [0.07, 0.22], // the decisions stand up out of the floor
  drift: [0.3, 0.43], // nobody checks: the lamp dims, the bases spread
  pulse: [0.52, 0.6], // the end condition travels the date line to the gate
  flash: [0.6, 0.625],
  undo: [0.625, 0.66], // the first decision sinks back; the cleanup task appears
  push: [0.735, 0.8], // an extension pushes one back
  board: [0.84, 0.91], // the whole book, as stacks
  pull: [0.945, 1],
};

const XS = [-7.5, -3, 1.5, 6];
const NAMES = ['Disabled test', 'Extra admin access', 'Hardcoded value', 'Skipped review'];
const LINE_Z = 0.95;
const GATE_X = 11.2;
const STATE_COLOUR = { overdue: 0xd98a77, due: 0xf2c98a, active: 0xd9d2bf, removed: 0x7a7467 };

export function createStage({ root, counts }) {
  const canvas = root.querySelector('canvas');
  const labelLayer = root.querySelector('[data-labels]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(dpr);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(INK);
  scene.fog = new THREE.FogExp2(INK, 0.03);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 300);

  /* Floor: dark, a little glossy, so the lamp pools on it. */
  const floor = new THREE.Mesh(new THREE.CircleGeometry(70, 96), new THREE.MeshStandardMaterial({ color: 0x12110e, roughness: 0.48, metalness: 0.3 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  /* The lamp, and its beam. */
  const lamp = new THREE.SpotLight(LAMP, 1500, 60, 0.5, 0.85, 1.6);
  lamp.position.set(1.5, 15, 4); lamp.target.position.set(0, 0, 0);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.bias = -0.0004; lamp.shadow.radius = 5;
  scene.add(lamp, lamp.target);
  scene.add(new THREE.HemisphereLight(0x9a968a, 0x050505, 0.32));
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uI: { value: 0.1 }, uC: { value: new THREE.Color(LAMP) } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uI; uniform vec3 uC; void main(){ float e=pow(abs(dot(normalize(vN),normalize(vV))),1.6); float h=smoothstep(0.,1.,vUv.y); gl_FragColor=vec4(uC, e*h*uI); }',
  });
  const L = new THREE.Vector3(1.5, 15, 4), T = new THREE.Vector3(0, 0, 0), len = L.distanceTo(T);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(7.5, len, 64, 1, true), beamMat);
  beam.position.copy(L).add(T).multiplyScalar(0.5); // apex at the lamp, open end on the floor
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), L.clone().sub(T).normalize());
  scene.add(beam);

  /* The date line, running along the floor to the gate. */
  const lineMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: LAMP, emissiveIntensity: 0.55, roughness: 1 });
  const line = new THREE.Mesh(new THREE.BoxGeometry(40, 0.02, 0.05), lineMat); line.position.set(2, 0.012, LINE_Z); scene.add(line);
  const tickMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: LAMP, emissiveIntensity: 0.3, roughness: 1 });
  for (let x = -16; x <= 20; x += 2) { const tk = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 0.28), tickMat); tk.position.set(x, 0.012, LINE_Z); scene.add(tk); }

  /* The decisions: monoliths that rise out of the floor, each with a lit tag. */
  const bodyGeo = new RoundedBoxGeometry(1.2, 3.4, 0.55, 5, 0.05); bodyGeo.translate(0, 1.7, 0);
  const plinthGeo = new RoundedBoxGeometry(1.6, 0.14, 0.95, 3, 0.03); plinthGeo.translate(0, 0.07, 0);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2b271e, metalness: 0.4, roughness: 0.42 });
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x2e2a21, metalness: 0.25, roughness: 0.62 });
  const monos = XS.map((x, i) => {
    const g = new THREE.Group(); g.position.set(x, -3.7, 0);
    const body = new THREE.Mesh(bodyGeo, bodyMat); body.castShadow = true; body.receiveShadow = true;
    const tagMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: LAMP, emissiveIntensity: 0.95, roughness: 1 });
    const tag = new THREE.Mesh(new THREE.BoxGeometry(1.215, 0.09, 0.565), tagMat); tag.position.y = 2.86;
    const plinth = new THREE.Mesh(plinthGeo, plinthMat); plinth.receiveShadow = true; plinth.castShadow = true;
    g.add(body, tag); scene.add(g);
    plinth.position.set(x, 0, 0); scene.add(plinth);
    return { g, body, tag, tagMat, plinth, x };
  });

  /* The gate at the far end of the line, and the pulse that travels to it. */
  const gateMat = new THREE.MeshStandardMaterial({ color: 0x1c1a15, emissive: LAMP, emissiveIntensity: 0, metalness: 0.6, roughness: 0.4 });
  const gate = new THREE.Group();
  [-0.7, 2.6].forEach((z) => { const p = new THREE.Mesh(new RoundedBoxGeometry(0.16, 3.6, 0.16, 3, 0.03), gateMat); p.position.set(GATE_X, 1.8, z); p.castShadow = true; gate.add(p); });
  const beamTop = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.16, 3.46, 3, 0.03), gateMat); beamTop.position.set(GATE_X, 3.6, 0.95); gate.add(beamTop);
  scene.add(gate);
  const pulseMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: LAMP, emissiveIntensity: 2.4, roughness: 1 });
  const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 16), pulseMat); scene.add(pulse);
  const pulseLight = new THREE.PointLight(LAMP, 0, 9, 1.8); scene.add(pulseLight);

  /* The cleanup task that appears where the first decision stood. */
  const cleanMat = new THREE.MeshStandardMaterial({ color: 0x24211a, emissive: LAMP, emissiveIntensity: 0.5, metalness: 0.4, roughness: 0.5 });
  const clean = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.6, 0.6, 4, 0.06), cleanMat); clean.position.set(XS[0], 0.3, 2.2); clean.castShadow = true; scene.add(clean);

  /* Trail left when a decision is pushed back. */
  const trail = [1, 2, 3].map((k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.04), tickMat.clone()); m.position.set(XS[1], 0.013, -k * 1.7); scene.add(m); return m; });

  /* The board: the whole book as stacks of thin brass plates, one per record. The state shows only as a fine edge light. */
  const COLS = [['overdue', -4.5], ['due', -1.5], ['active', 1.5], ['removed', 4.5]];
  const PLATE_H = 0.1, PITCH = 0.2;
  const plateGeo = new RoundedBoxGeometry(1.5, PLATE_H, 1.5, 2, 0.012);
  const edgeGeo = new THREE.BoxGeometry(1.504, 0.012, 1.504);
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x2b271e, metalness: 0.45, roughness: 0.4 });
  const stacks = COLS.map(([k, x]) => {
    const real = counts?.[k] ?? 0;
    const n = real ? Math.max(1, Math.min(10, real)) : 0;
    const cubes = Array.from({ length: n }, (_, i) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(plateGeo, plateMat); body.position.y = PLATE_H / 2; body.castShadow = true; body.receiveShadow = true;
      const edge = new THREE.Mesh(edgeGeo, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: STATE_COLOUR[k], emissiveIntensity: 1.6, roughness: 1 }));
      edge.position.y = PLATE_H * 0.5;
      g.add(body, edge); g.position.set(x, i * PITCH, -2.4); g.visible = false; scene.add(g); return g;
    });
    return { k, x, cubes, real };
  });

  /* Composer: bloom for the lit parts, a vignette, filmic tone mapping. */
  const composer = new EffectComposer(renderer, { multisampling: 4 });
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new EffectPass(camera,
    new BloomEffect({ intensity: 0.6, luminanceThreshold: 0.8, luminanceSmoothing: 0.25, mipmapBlur: true }),
    new VignetteEffect({ offset: 0.28, darkness: 0.75 }),
    new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));

  /* Labels pinned to things in the scene. */
  const v = new THREE.Vector3();
  const LABELS = [
    ...NAMES.map((name, i) => ({ id: `n${i}`, text: name, win: [0.1 + i * 0.025, 0.14 + i * 0.025, 0.44, 0.47], at: () => v.set(XS[i], 3.55 + monos[i].g.position.y, monos[i].g.position.z) })),
    { id: 'end', text: 'PAY-120 moves to Done', sub: 'End condition met', win: [0.55, 0.585, 0.64, 0.665], at: () => v.set(GATE_X, 4.1, LINE_Z) },
    { id: 'clean', text: 'PAY-131 · Remove old payment API', sub: 'Created, linked, assigned to the owner', win: [0.645, 0.67, 0.71, 0.73], at: () => v.set(XS[0], 1.2, 2.2) },
    { id: 'push', text: '+14 days', sub: 'Reason logged', win: [0.755, 0.775, 0.805, 0.835], at: () => v.set(monos[1].g.position.x, 3.9, monos[1].g.position.z) },
    ...stacks.map((s, i) => ({ id: `b${i}`, text: `${s.real}`, sub: s.k, win: [0.87 + i * 0.006, 0.9, 0.92, 0.945], big: true, at: () => v.set(s.x, Math.max(1, s.cubes.length) * PITCH + 0.55, -2.4) })),
  ].map((l) => {
    const el = document.createElement('div'); el.className = `pin${l.big ? ' big' : ''}`;
    el.innerHTML = `<b>${l.text}</b>${l.sub ? `<span>${l.sub}</span>` : ''}`;
    labelLayer.appendChild(el); return { ...l, el };
  });

  const caps = [...root.querySelectorAll('[data-cap]')].map((el) => ({ el, w: CAPTIONS[el.dataset.cap] }));
  const progressFill = root.querySelector('[data-progress]');
  const cue = root.querySelector('[data-cue]');

  /* Scene state for scroll offset t. */
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e) => { pointer.tx = e.clientX / innerWidth - 0.5; pointer.ty = e.clientY / innerHeight - 0.5; };
  window.addEventListener('pointermove', onMove, { passive: true });

  function pose(t, now) {
    // Rise: each decision stands up in turn; the middle one first, alone, in the lamp.
    const RISE = { 2: [0.045, 0.125], 0: [0.105, 0.18], 1: [0.14, 0.215], 3: [0.175, 0.25] };
    monos.forEach((m, i) => {
      let up = outCubic(seg(t, ...RISE[i]));
      if (i === 0) up *= 1 - inOutCubic(seg(t, PHASE.undo[0], PHASE.undo[1])); // the first one sinks back when its condition is met
      m.g.position.y = lerp(-3.7, 0, up);
      m.g.visible = up > 0.001;
      const drift = sine(seg(t, ...PHASE.drift));
      m.plinth.scale.set(1 + drift * 0.55, 1 + drift * 2.2, 1 + drift * 0.6);
      m.plinth.visible = up > 0.001;
      m.plinth.position.y = 0;
      m.tagMat.emissiveIntensity = lerp(0.95, 0.12, drift) * (i === 0 ? 1 - sine(seg(t, PHASE.flash[0], PHASE.undo[1])) : 1);
    });
    // Pushed back: the second one slides away along the floor, leaving ticks.
    const push = inOutCubic(seg(t, ...PHASE.push));
    monos[1].g.position.z = -push * 5.2; monos[1].plinth.position.z = -push * 5.2;
    trail.forEach((m, i) => { const s = seg(push, i / 3, (i + 1) / 3); m.scale.set(s, 1, 1); m.visible = s > 0; });
    // The lamp slowly dims while nobody checks, then returns.
    const drift = sine(seg(t, ...PHASE.drift)), back = sine(seg(t, 0.47, 0.52));
    const dim = drift * (1 - back);
    lamp.intensity = lerp(1500, 620, dim) * (1 - sine(seg(t, PHASE.pull[0], PHASE.pull[1])));
    beamMat.uniforms.uI.value = lerp(0.12, 0.05, dim) * (1 - sine(seg(t, PHASE.pull[0], PHASE.pull[1])));
    scene.fog.density = lerp(0.03, 0.05, dim) + sine(seg(t, PHASE.pull[0], PHASE.pull[1])) * 0.09;
    // The pulse travels the date line; the gate answers.
    const p = sine(seg(t, ...PHASE.pulse));
    const px = lerp(XS[0], GATE_X - 0.3, p);
    pulse.position.set(px, 0.22, LINE_Z);
    const pv = seg(t, PHASE.pulse[0] - 0.015, PHASE.pulse[0]) * (1 - seg(t, PHASE.flash[1], PHASE.undo[0] + 0.02));
    pulse.visible = pv > 0.01; pulse.scale.setScalar(Math.max(0.001, pv));
    pulseLight.position.copy(pulse.position).setY(0.6); pulseLight.intensity = 9 * pv;
    const flash = Math.sin(Math.PI * seg(t, ...PHASE.flash));
    gateMat.emissiveIntensity = 0.9 * sine(seg(t, 0.585, 0.605)) * (1 - 0.75 * seg(t, 0.66, 0.7)) + flash * 0.6;
    const lineFade = 1 - sine(seg(t, 0.8, 0.84));
    lineMat.emissiveIntensity = (0.55 + 0.7 * sine(seg(t, PHASE.pulse[0], PHASE.pulse[1])) * (1 - seg(t, PHASE.flash[1], 0.66))) * lineFade;
    tickMat.emissiveIntensity = 0.3 * lineFade;
    // The cleanup task.
    const cl = outCubic(seg(t, PHASE.undo[0] + 0.01, PHASE.undo[1] + 0.02));
    clean.scale.setScalar(Math.max(0.001, cl)); clean.visible = cl > 0.001; clean.position.y = 0.3 + (1 - cl) * 0.6;
    // The board: stacks of cubes for every record; the decisions settle away behind them.
    const bd = seg(t, ...PHASE.board);
    stacks.forEach((s, si) => s.cubes.forEach((m, i) => {
      const k = outCubic(seg(bd, si * 0.08 + i * 0.035, si * 0.08 + i * 0.035 + 0.3));
      m.visible = k > 0.001; m.scale.set(1, Math.max(0.001, k), 1); m.position.y = i * PITCH + (1 - k) * 0.6;
    }));
    const settle = sine(seg(t, PHASE.board[0] - 0.02, PHASE.board[0] + 0.05));
    monos.forEach((m, i) => { if (i !== 0) { m.g.position.y = lerp(m.g.position.y, -3.7, settle); m.plinth.visible = m.plinth.visible && settle < 0.98; } });
    clean.visible = clean.visible && settle < 0.5;
    trail.forEach((m) => { if (settle > 0.5) m.visible = false; });
    pulse.visible = pulse.visible;

    /* Camera: a crew's shots, not a turntable. */
    // 1. The lamp, the first decision, then a slow push as the others stand.
    a.set(1.5, 0.35, 17.5); b.set(-0.6, 1.9, 9.8);
    camPos.lerpVectors(a, b, sine(seg(t, 0.03, 0.26)));
    a.set(1.5, 3.2, 0); b.set(-1.2, 1.9, 0);
    camLook.lerpVectors(a, b, sine(seg(t, 0.03, 0.26)));
    // 2. Nobody checks: nearly still, a creep forward and a lowering.
    const s2 = sine(seg(t, 0.28, 0.46));
    camPos.x += lerp(0, -0.4, s2); camPos.y += lerp(0, -0.35, s2); camPos.z += lerp(0, -1.6, s2);
    // 3. It follows the pulse down the line, and ends beside the gate.
    const s3 = sine(seg(t, 0.47, 0.54)), s3b = sine(seg(t, 0.54, 0.66));
    if (s3 > 0) {
      const follow = lerp(XS[0] + 1, GATE_X - 5.2, p);
      a.set(follow, 0.85, 5.4); camPos.lerp(a, s3);
      b.set(lerp(XS[0], GATE_X - 1, p), 1.3, LINE_Z); camLook.lerp(b, s3);
    }
    // The gate has answered: the camera comes back down the line to where the first decision stood.
    const back3 = sine(seg(t, 0.605, 0.655));
    if (back3 > 0) { a.set(-5.2, 2.5, 7.4); camPos.lerp(a, back3); b.set(-7.2, 1.0, 1.5); camLook.lerp(b, back3); }
    // 4. Back to the row, to watch one be pushed back.
    const s4 = sine(seg(t, 0.69, 0.735));
    if (s4 > 0) { a.set(-3.6, 2.3, 8.4); camPos.lerp(a, s4); b.set(-3, 1.6, -1.2 - push * 1.6); camLook.lerp(b, s4); }
    // 5. A crane up and over the stacks.
    const s5 = sine(seg(t, 0.81, 0.9));
    if (s5 > 0) { a.set(0.5, 6.6, 9.4); camPos.lerp(a, s5); camPos.x += Math.sin(Math.PI * s5) * -3.2; b.set(0, 0.5, -2.2); camLook.lerp(b, s5); }
    // The finish: back and away.
    const pull = sine(seg(t, ...PHASE.pull));
    camPos.sub(camLook).multiplyScalar(1 + pull * 1.5).add(camLook);

    // Life: a breath of sway, and the pointer leans the camera a little.
    pointer.x += (pointer.tx - pointer.x) * 0.05; pointer.y += (pointer.ty - pointer.y) * 0.05;
    const sway = reduced ? 0 : 1;
    camera.position.set(camPos.x + pointer.x * 0.9 + Math.sin(now * 0.00032) * 0.09 * sway, camPos.y - pointer.y * 0.45 + Math.sin(now * 0.00041) * 0.05 * sway, camPos.z);
    // A little roll, only where a shot leans into its subject.
    const roll = 0.04 * win(t, [0.3, 0.34, 0.43, 0.47]) - 0.055 * win(t, [0.5, 0.54, 0.6, 0.65]) + 0.04 * win(t, [0.7, 0.72, 0.74, 0.76]) + 0.07 * win(t, [0.82, 0.85, 0.87, 0.9]);
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(camLook);
    // Keep the subject clear of the captions: shift the lens sideways on the shots that hold text at the left.
    const SHIFTS = [[0.07, 0.12, 0.245, 0.29, 0.1], [0.3, 0.34, 0.435, 0.475, -0.1], [0.5, 0.54, 0.655, 0.695, 0.1], [0.725, 0.755, 0.805, 0.835, -0.1], [0.85, 0.88, 0.92, 0.945, 0.07]];
    const shiftX = SHIFTS.reduce((acc, [a1, b1, c1, d1, k]) => acc + win(t, [a1, b1, c1, d1]) * k, 0);
    camera.setViewOffset(innerWidth, innerHeight, -shiftX * innerWidth, 0, innerWidth, innerHeight);
  }

  function overlays(t) {
    for (const c of caps) {
      const o = win(t, c.w);
      const inK = sine(seg(t, c.w[0], c.w[1])), outK = sine(seg(t, c.w[2], c.w[3]));
      c.el.style.opacity = o.toFixed(3);
      c.el.style.visibility = o < 0.004 ? 'hidden' : 'visible';
      c.el.style.transform = `translate3d(0, ${((1 - inK) * 26 - outK * 20).toFixed(1)}px, 0)`;
      c.el.style.filter = o < 0.98 ? `blur(${((1 - o) * 6).toFixed(1)}px)` : 'none';
    }
    const w = innerWidth, h = innerHeight;
    for (const l of LABELS) {
      const o = win(t, l.win);
      if (o < 0.01) { l.el.style.visibility = 'hidden'; continue; }
      l.at(); v.project(camera);
      if (v.z > 1) { l.el.style.visibility = 'hidden'; continue; }
      l.el.style.visibility = 'visible'; l.el.style.opacity = o.toFixed(3);
      l.el.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * h).toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
    if (progressFill) progressFill.style.transform = `scaleY(${t.toFixed(4)})`;
    if (cue) cue.style.opacity = (1 - seg(t, 0.005, 0.04)).toFixed(3);
  }

  /* Size */
  function size() {
    const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight;
    renderer.setSize(w, h, false); composer.setSize(w, h);
    camera.aspect = w / h; camera.fov = w / h < 0.9 ? 52 : 34; camera.updateProjectionMatrix();
  }
  size();
  const ro = new ResizeObserver(size); ro.observe(root);

  /* Scroll physics: scrolling sets a target; the scene glides to it, never faster than MAX_SPEED per second. */
  let offset = 0, last = performance.now(), raf, running = true, first = true;
  const targetOf = () => { const max = document.documentElement.scrollHeight - innerHeight; return max > 0 ? clamp01(scrollY / max) : 0; };
  const frame = (now) => {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const target = targetOf();
    if (first) { offset = target; first = false; }
    const step = (target - offset) * (1 - Math.exp(-dt / (reduced ? 0.01 : DAMPING)));
    const cap = MAX_SPEED * dt;
    offset += Math.max(-cap, Math.min(cap, step));
    if (Math.abs(target - offset) < 1e-5) offset = target;
    pose(offset, now); overlays(offset);
    composer.render(dt);
    canvas.style.opacity = '1';
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    snap() { offset = targetOf(); },
    goto(t) { const max = document.documentElement.scrollHeight - innerHeight; window.scrollTo({ top: t * max, behavior: 'smooth' }); },
    dispose() {
      running = false; cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('pointermove', onMove);
      labelLayer.innerHTML = ''; composer.dispose(); pmrem.dispose(); renderer.dispose();
      scene.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose?.()); });
    },
  };
}
