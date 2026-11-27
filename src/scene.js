import * as THREE from 'three';

const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const damp = (k, dt) => 1 - Math.exp(-k * dt);

// Point-cloud "ocean" sheets. dir = +1 normal, -1 the inverted ocean above.
function oceanSheet(y, dir) {
  const n = 170, size = 140, pos = new Float32Array(n * n * 3);
  let i = 0;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    pos[i++] = (a / (n - 1) - 0.5) * size; pos[i++] = 0; pos[i++] = (b / (n - 1) - 0.5) * size;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uDir: { value: dir }, uY: { value: y }, uAlpha: { value: dir > 0 ? 0.75 : 0.32 } },
    vertexShader: `
      uniform float uTime, uDir, uY; varying float vA;
      void main(){
        vec3 p = position;
        float t = uTime * uDir;
        float w = sin(p.x*.12 + t*.6)*.55 + sin(p.z*.09 - t*.45)*.7 + sin((p.x+p.z)*.05 + t*.3)*.9;
        p.y = uY + w * uDir;
        vec4 mv = modelViewMatrix * vec4(p,1.);
        float d = length(mv.xyz);
        vA = smoothstep(62., 6., d) * (.45 + .55 * smoothstep(-1.5, 1.8, w));
        gl_PointSize = clamp(70. / d, 1., 3.2);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uAlpha; varying float vA;
      void main(){ vec2 c = gl_PointCoord-.5; if(dot(c,c)>.25) discard; gl_FragColor = vec4(vec3(.86,.88,.92), vA*uAlpha); }`,
  });
  return new THREE.Points(g, m);
}

// Suspended dust drifting upward: time flowing the other way.
function dust() {
  const n = 5000, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = 2.5 + Math.random() ** 0.7 * 38, a = Math.random() * TAU;
    pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = (Math.random() - 0.5) * 22; pos[i * 3 + 2] = Math.sin(a) * r;
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime; attribute float seed; varying float vA;
      void main(){
        vec3 p = position;
        p.y = mod(p.y + 11. + uTime * (.08 + seed * .25), 22.) - 11.;
        p.x += sin(uTime*.2 + seed*40.)*.3;
        vec4 mv = modelViewMatrix * vec4(p,1.);
        float d = length(mv.xyz);
        vA = smoothstep(45., 3., d) * (.35 + .65*abs(sin(uTime*(.5+seed) + seed*90.))) * smoothstep(11., 8., abs(p.y));
        gl_PointSize = clamp((14. + seed*26.) / d, .8, 4.);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main(){ vec2 c = gl_PointCoord-.5; float k = smoothstep(.25,.0,dot(c,c)); gl_FragColor = vec4(vec3(.92,.94,1.), vA*k*.7); }`,
  });
  return new THREE.Points(g, m);
}

// Layout: columns around the viewer, up to three rows, gently scattered.
export function layout(n) {
  const rows = n <= 8 ? 1 : n <= 20 ? 2 : 3;
  const cols = Math.max(10, Math.ceil(n / rows));
  const rowY = rows === 1 ? [0] : rows === 2 ? [-1.1, 1.1] : [-2.1, 0, 2.1];
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const h = Math.sin(i * 12.9898) * 43758.5453; const j = h - Math.floor(h);
    out.push({ angle: (c / cols) * TAU + (r % 2) * (TAU / cols / 2), y: rowY[r] + (j - 0.5) * 0.5, radius: 8.6 + (j - 0.5) * 3.2, phase: j * TAU });
  }
  return { slots: out, step: TAU / cols };
}

function placeholderTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 4;
  const x = c.getContext('2d'); x.fillStyle = '#16171b'; x.fillRect(0, 0, 4, 4);
  return new THREE.CanvasTexture(c);
}

export class MemoryOcean {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 1);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x000000, 0.055);
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.05, 200);
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.oceanLow = oceanSheet(-5.2, 1);
    this.oceanHigh = oceanSheet(7.5, -1);
    this.dust = dust();
    this.scene.add(this.oceanLow, this.oceanHigh, this.dust);

    this.items = [];           // { id, mesh, edge, slot, aspect }
    this.byId = new Map();
    this.yaw = 0; this.yawTarget = 0; this.step = TAU / 8;
    this.zoomK = 1; this.zoomTarget = 1;
    this.look = { x: 0, y: 0 };  // parallax from pointer, -1..1
    this.pointer = null;       // NDC or null
    this.hovered = null;
    this.focus = null;         // { id, t, dir, zoom, zoomTarget, mesh }
    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this.time = 0;
    this.onFrame = null;

    this.focusMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, fog: false, depthTest: false }));
    this.focusMesh.renderOrder = 10; this.focusMesh.visible = false;
    this.scene.add(this.focusMesh);

    this.resize();
    addEventListener('resize', () => this.resize());
    this.renderer.setAnimationLoop(() => this.frame());
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.baseFov = w / h < 1 ? 78 : 58; this.camera.updateProjectionMatrix();
  }

  setPhotos(list) {
    for (const it of this.items) { this.world.remove(it.group); it.mesh.material.map?.dispose(); it.mesh.material.dispose(); it.mesh.geometry.dispose(); }
    this.items = []; this.byId.clear(); this.hovered = null;
    const { slots, step } = layout(list.length);
    this.step = step;
    const ph = placeholderTexture();
    list.forEach((p, i) => {
      const slot = slots[i];
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ map: ph, transparent: true, opacity: 0, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 }));
      edge.position.z = 0.002;
      group.add(mesh, edge);
      group.position.set(Math.sin(slot.angle) * slot.radius, slot.y, -Math.cos(slot.angle) * slot.radius);
      group.lookAt(0, slot.y, 0);
      mesh.userData.id = p.id;
      this.world.add(group);
      const it = { id: p.id, index: i, group, mesh, edge, slot, aspect: 4 / 3, appear: 0, delay: i * 0.035 };
      this.setAspect(it, 4 / 3);
      this.items.push(it); this.byId.set(p.id, it);
    });
  }

  setAspect(it, aspect) {
    it.aspect = aspect;
    const h = 1.6, w = Math.min(h * aspect, 2.5), hh = w / aspect;
    it.mesh.scale.set(w, hh, 1); it.edge.scale.set(w, hh, 1);
  }

  setTexture(id, tex, aspect) {
    const it = this.byId.get(id); if (!it) return;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    it.mesh.material.map = tex; it.mesh.material.needsUpdate = true;
    this.setAspect(it, aspect);
  }

  rotate(dir) { // dir: -1 turns the space to the left, +1 to the right
    this.yawTarget -= dir * this.step;
  }
  drag(dx) { this.yawTarget -= dx; this.yaw -= dx; } // dx > 0 drags the space right
  zoom(f) { // f > 1 zooms in
    if (this.focus) { this.focus.zoomTarget = THREE.MathUtils.clamp(this.focus.zoomTarget * f, 1, 3.2); return; }
    this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget * f, 0.75, 2.6);
  }
  zoomLevel() { return this.focus ? this.focus.zoomTarget : this.zoomTarget; }

  // Photo nearest the middle of the view.
  centered() {
    let best = null, bd = Infinity; const v = new THREE.Vector3();
    for (const it of this.items) {
      it.mesh.getWorldPosition(v); v.project(this.camera);
      if (v.z > 1) continue;
      const d = v.x * v.x + v.y * v.y;
      if (d < bd) { bd = d; best = it.id; }
    }
    return best;
  }

  open(id, hiTex) {
    const it = this.byId.get(id); if (!it) return;
    if (this.focus && this.focus.id !== id) this.byId.get(this.focus.id).group.visible = true;
    const m = this.focusMesh.material;
    m.map = hiTex || it.mesh.material.map; m.needsUpdate = true; m.opacity = 1;
    const from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: new THREE.Vector3() };
    it.mesh.matrixWorld.decompose(from.pos, from.quat, from.scale);
    this.focus = { id, t: this.focus ? 0.6 : 0, dir: 1, from, zoom: 1, zoomTarget: 1, aspect: it.aspect, pan: { x: 0, y: 0 } };
    this.focusMesh.visible = true;
    it.group.visible = false;
  }
  swapFocusTexture(id, tex) { if (this.focus?.id === id) { this.focusMesh.material.map = tex; this.focusMesh.material.needsUpdate = true; } }
  close() { if (this.focus) this.focus.dir = -1; }
  pan(dx, dy) { if (this.focus) { this.focus.pan.x += dx; this.focus.pan.y += dy; } }

  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    const t = this.time;
    this.yaw = lerp(this.yaw, this.yawTarget, damp(5, dt));
    this.zoomK = lerp(this.zoomK, this.zoomTarget, damp(5, dt));
    this.world.rotation.y = this.yaw;
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.baseFov) / 2) / this.zoomK)); this.camera.updateProjectionMatrix();
    // parallax: the viewer's head turns a little toward the pointer
    const tx = this.focus ? 0 : -this.look.x * 0.12, ty = this.focus ? 0 : this.look.y * 0.08;
    this.camera.rotation.y = lerp(this.camera.rotation.y, tx, damp(3, dt));
    this.camera.rotation.x = lerp(this.camera.rotation.x, ty, damp(3, dt));
    this.camera.position.y = Math.sin(t * 0.25) * 0.12;
    this.camera.updateMatrixWorld();

    for (const m of [this.oceanLow, this.oceanHigh, this.dust]) m.material.uniforms.uTime.value = t;
    this.oceanLow.rotation.y = this.oceanHigh.rotation.y = this.yaw * 0.35;

    // hover
    let hov = null;
    if (this.pointer && !this.focus) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hit = this.raycaster.intersectObjects(this.items.map((i) => i.mesh), false)[0];
      hov = hit?.object.userData.id ?? null;
    }
    this.hovered = hov;

    const dim = this.focus ? 1 - Math.min(1, this.focus.t / 0.6) * 0.8 : 1;
    for (const it of this.items) {
      if (it.delay > 0) { it.delay -= dt; continue; }
      it.appear = Math.min(1, it.appear + dt * 1.4);
      const on = it.id === hov;
      it.group.position.y = it.slot.y + Math.sin(t * 0.6 + it.slot.phase) * 0.1;
      const s = lerp(it.group.scale.x, on ? 1.12 : 1, damp(8, dt));
      it.group.scale.setScalar(s * (0.9 + 0.1 * it.appear));
      it.mesh.material.opacity = it.appear * dim * (on ? 1 : 0.9);
      it.edge.material.opacity = (on ? 0.7 : 0.16) * it.appear * dim;
    }

    if (this.focus) this.updateFocus(dt);
    this.renderer.render(this.scene, this.camera);
    this.onFrame?.(t);
  }

  updateFocus(dt) {
    const f = this.focus;
    f.t = THREE.MathUtils.clamp(f.t + dt * f.dir, 0, 0.6);
    f.zoom = lerp(f.zoom, f.zoomTarget, damp(6, dt));
    const k = f.t / 0.6, e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const dist = 4;
    const vh = 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2), vw = vh * this.camera.aspect;
    const fit = Math.min(vh * 0.68, (vw * 0.86) / f.aspect);
    const to = new THREE.Vector3(f.pan.x, f.pan.y + vh * 0.05, -dist).applyMatrix4(this.camera.matrixWorld);
    const q = this.camera.quaternion;
    const m = this.focusMesh;
    m.position.lerpVectors(f.from.pos, to, e);
    m.quaternion.slerpQuaternions(f.from.quat, q, e);
    const sx = lerp(f.from.scale.x, fit * f.aspect * f.zoom, e), sy = lerp(f.from.scale.y, fit * f.zoom, e);
    m.scale.set(sx, sy, 1);
    if (f.dir < 0 && f.t === 0) {
      const it = this.byId.get(f.id); if (it) it.group.visible = true;
      m.visible = false; this.focus = null;
    }
  }
}
