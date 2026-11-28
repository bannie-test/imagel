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

// Layout: a shell of photos around the viewer (latitude ±55°), at mixed depths.
// Small albums are padded with "echoes" (dimmer, farther copies) so the space stays full.
export const MIN_NODES = 110;
export function layout(n) {
  const total = n ? Math.max(n, MIN_NODES) : 0;
  const golden = Math.PI * (3 - Math.sqrt(5));
  // Fibonacci points on the band, then a seeded shuffle so real photos spread everywhere.
  const spots = Array.from({ length: total }, (_, k) => ({ sinLat: (1 - (2 * (k + 0.5)) / total) * 0.82, lon: k * golden }));
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = total - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [spots[k], spots[j]] = [spots[j], spots[k]]; }
  const nodes = [];
  for (let i = 0; i < total; i++) {
    const j = rnd(), echo = i >= n;
    const depth = echo ? 10.5 + j * 4 : 7 + j * 3.5;
    nodes.push({
      photo: i % n, echo,
      lat: Math.asin(spots[i].sinLat), lon: spots[i].lon,
      radius: depth,
      flow: (depth < 9.2 ? 1 : -1) * (0.012 + j * 0.02),   // near and far currents run opposite ways
      phase: j * TAU,
    });
  }
  return nodes;
}

function placeholderTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 4;
  const x = c.getContext('2d'); x.fillStyle = '#16171b'; x.fillRect(0, 0, 4, 4);
  return new THREE.CanvasTexture(c);
}

// Full-screen gradient behind an opened photo, from the photo's own colours.
function backdrop() {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, fog: false,
    uniforms: { uA: { value: new THREE.Color(0.2, 0.2, 0.25) }, uB: { value: new THREE.Color(0.05, 0.05, 0.08) }, uAlpha: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2., 0., 1.); }`,
    fragmentShader: `
      uniform vec3 uA, uB; uniform float uAlpha, uTime; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        vec2 p = vUv - .5;
        vec2 c1 = vec2(-.18 + .05*sin(uTime*.3), .12), c2 = vec2(.25, -.2 + .05*cos(uTime*.25));
        float a = smoothstep(.75, 0., length(p - c1)), b = smoothstep(.85, 0., length(p - c2));
        vec3 col = mix(uB * .45, uA * .95, a);
        col = mix(col, uB * .9, b * .6);
        col *= 1. - smoothstep(.35, .85, length(p)) * .75;        // vignette into black
        col += (hash(vUv * 900. + uTime) - .5) * .03;              // film grain
        gl_FragColor = vec4(col, uAlpha);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
  mesh.frustumCulled = false; mesh.renderOrder = 9;
  return mesh;
}

const V = new THREE.Vector3();

export class MemoryOcean {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 1);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x000000, 0.042);
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.05, 200);
    this.camera.rotation.order = 'YXZ';
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.oceanLow = oceanSheet(-5.2, 1);
    this.oceanHigh = oceanSheet(7.5, -1);
    this.dust = dust();
    this.scene.add(this.oceanLow, this.oceanHigh, this.dust);

    this.nodes = [];           // one mesh per node; several nodes may show the same photo
    this.photos = [];          // { id, map, aspect }
    this.byId = new Map();
    // view direction with momentum (radians, radians/second)
    this.yaw = 0; this.pitch = 0; this.vYaw = 0; this.vPitch = 0;
    this.zoomK = 1; this.zoomTarget = 1;
    this.look = { x: 0, y: 0 };
    this.pointer = null;
    this.hovered = null; this.hoveredNode = null;
    this.focus = null;
    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this.time = 0;
    this.speed = 0;            // smoothed |velocity|, drives the flow effects

    this.backdrop = backdrop();
    this.scene.add(this.backdrop);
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
    this.camera.aspect = w / h; this.baseFov = w / h < 1 ? 80 : 62;
    this.camera.updateProjectionMatrix();
  }

  setPhotos(list) {
    for (const nd of this.nodes) { this.world.remove(nd.group); nd.mesh.material.dispose(); }
    for (const p of this.photos) if (p.map !== this.placeholder) p.map.dispose();
    this.placeholder ??= placeholderTexture();
    this.nodes = []; this.byId.clear(); this.hovered = this.hoveredNode = null;
    this.photos = list.map((p, i) => ({ id: p.id, index: i, map: this.placeholder, aspect: 4 / 3, colors: null }));
    this.photos.forEach((p) => this.byId.set(p.id, p));
    this.geo ??= new THREE.PlaneGeometry(1, 1);
    this.edgeGeo ??= new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1));
    layout(list.length).forEach((slot, k) => {
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ map: this.placeholder, transparent: true, opacity: 0, side: THREE.DoubleSide }));
      const edge = new THREE.LineSegments(this.edgeGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }));
      edge.position.z = 0.002;
      group.add(mesh, edge);
      const nd = { slot, group, mesh, edge, photo: this.photos[slot.photo], appear: 0, delay: (slot.echo ? 0.35 : 0) + Math.min(k, 60) * 0.008, lag: { lon: 0, lat: 0 } };
      mesh.userData.node = nd;
      this.world.add(group);
      this.nodes.push(nd);
      this.sizeNode(nd);
    });
  }

  sizeNode(nd) {
    const a = nd.photo.aspect, h = nd.slot.echo ? 1.05 : 1.2, w = Math.min(h * a, 1.9), hh = w / a;
    nd.mesh.scale.set(w, hh, 1); nd.edge.scale.set(w, hh, 1);
  }

  setTexture(id, tex, aspect, colors) {
    const p = this.byId.get(id); if (!p) return;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    p.map = tex; p.aspect = aspect; p.colors = colors;
    for (const nd of this.nodes) if (nd.photo === p) { nd.mesh.material.map = tex; nd.mesh.material.needsUpdate = true; this.sizeNode(nd); }
  }

  // Throw the view: dx > 0 sends the space to the right, dy > 0 sends it down (radians/second).
  fling(dx, dy = 0) { this.vYaw += dx; this.vPitch += dy; }
  rotate(dir) { this.fling(dir * 1.6, 0); }
  drag(dx, dy = 0) { this.yaw += dx; this.pitch += dy; this.vYaw = dx * 30; this.vPitch = dy * 30; }
  zoom(f) {
    if (this.focus) { this.focus.zoomTarget = THREE.MathUtils.clamp(this.focus.zoomTarget * f, 1, 3.2); return; }
    this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget * f, 0.75, 2.6);
  }

  centered() {
    let best = null, bd = Infinity;
    for (const nd of this.nodes) {
      if (nd.slot.echo) continue;
      nd.mesh.getWorldPosition(V).project(this.camera);
      if (V.z > 1) continue;
      const d = V.x * V.x + V.y * V.y;
      if (d < bd) { bd = d; best = nd.photo.id; }
    }
    return best;
  }

  nodeFor(id) {
    if (this.hoveredNode?.photo.id === id) return this.hoveredNode;
    return this.nodes.find((n) => n.photo.id === id && !n.slot.echo);
  }

  open(id, hiTex) {
    const p = this.byId.get(id), nd = this.nodeFor(id); if (!p || !nd) return;
    if (this.focus) this.focus.node.group.visible = true;
    const m = this.focusMesh.material;
    m.map = hiTex || p.map; m.needsUpdate = true; m.opacity = 1;
    const from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: new THREE.Vector3() };
    nd.mesh.matrixWorld.decompose(from.pos, from.quat, from.scale);
    const [a, b] = p.colors || [[60, 60, 70], [15, 15, 20]];
    const u = this.backdrop.material.uniforms;
    u.uA.value.setRGB(a[0] / 255, a[1] / 255, a[2] / 255, THREE.SRGBColorSpace);
    u.uB.value.setRGB(b[0] / 255, b[1] / 255, b[2] / 255, THREE.SRGBColorSpace);
    this.focus = { id, node: nd, t: this.focus ? 0.6 : 0, dir: 1, from, zoom: 1, zoomTarget: 1, aspect: p.aspect, pan: { x: 0, y: 0 } };
    this.vYaw = this.vPitch = 0;
    this.focusMesh.visible = true;
    nd.group.visible = false;
  }
  swapFocusTexture(id, tex) { if (this.focus?.id === id) { this.focusMesh.material.map = tex; this.focusMesh.material.needsUpdate = true; } }
  close() { if (this.focus) this.focus.dir = -1; }
  pan(dx, dy) { if (this.focus) { this.focus.pan.x += dx; this.focus.pan.y += dy; } }

  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    const t = this.time;

    // momentum: a flick keeps the space flowing, then it settles
    this.yaw += this.vYaw * dt; this.pitch += this.vPitch * dt;
    const fr = Math.exp(-1.6 * dt); this.vYaw *= fr; this.vPitch *= fr;
    const lim = 0.85; // soft walls above and below
    if (this.pitch > lim) { this.vPitch -= (this.pitch - lim) * 12 * dt; this.pitch = Math.min(this.pitch, lim + 0.25); }
    if (this.pitch < -lim) { this.vPitch -= (this.pitch + lim) * 12 * dt; this.pitch = Math.max(this.pitch, -lim - 0.25); }
    this.speed = lerp(this.speed, Math.hypot(this.vYaw, this.vPitch), damp(6, dt));

    this.zoomK = lerp(this.zoomK, this.zoomTarget, damp(5, dt));
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.baseFov) / 2) / this.zoomK));
    this.camera.updateProjectionMatrix();
    const px = this.focus ? 0 : -this.look.x * 0.1, py = this.focus ? 0 : this.look.y * 0.07;
    this.camera.rotation.set(this.pitch + py, this.yaw + px, 0);
    this.camera.position.y = Math.sin(t * 0.25) * 0.12;
    this.camera.updateMatrixWorld();

    for (const m of [this.oceanLow, this.oceanHigh, this.dust]) m.material.uniforms.uTime.value = t;
    this.dust.rotation.y = lerp(this.dust.rotation.y, this.vYaw * 0.12, damp(3, dt));

    // place nodes: each drifts with its current; far ones trail behind fast turns
    const vy = this.vYaw, vp = this.vPitch;
    for (const nd of this.nodes) {
      const s = nd.slot, depthLag = (s.radius - 6) / 8;
      nd.lag.lon = lerp(nd.lag.lon, vy * 0.16 * depthLag, damp(4, dt));
      nd.lag.lat = lerp(nd.lag.lat, vp * 0.12 * depthLag, damp(4, dt));
      const lon = s.lon + t * s.flow + nd.lag.lon;
      const lat = THREE.MathUtils.clamp(s.lat + Math.sin(t * 0.21 + s.phase) * 0.035 + nd.lag.lat, -1.2, 1.2);
      const r = s.radius + Math.sin(t * 0.33 + s.phase) * 0.25;
      nd.group.position.set(Math.sin(lon) * Math.cos(lat) * r, Math.sin(lat) * r, -Math.cos(lon) * Math.cos(lat) * r);
      nd.group.lookAt(0, 0, 0);
      nd.group.rotateZ(Math.sin(t * 0.4 + s.phase) * 0.04 - vy * 0.03);
    }

    // hover
    let hovNode = null;
    if (this.pointer && !this.focus) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      hovNode = this.raycaster.intersectObjects(this.nodes.map((n) => n.mesh), false)[0]?.object.userData.node ?? null;
    }
    this.hoveredNode = hovNode; this.hovered = hovNode?.photo.id ?? null;

    const ft = this.focus ? Math.min(1, this.focus.t / 0.6) : 0;
    const dim = 1 - ft * 0.85;
    const stretch = 1 + Math.min(0.5, Math.abs(vy) * 0.06);
    for (const nd of this.nodes) {
      if (nd.delay > 0) { nd.delay -= dt; continue; }
      nd.appear = Math.min(1, nd.appear + dt * 2.2);
      const on = nd === hovNode, base = nd.slot.echo ? 0.42 : 0.92;
      const sc = lerp(nd.group.scale.y, on ? 1.15 : 1, damp(8, dt));
      nd.group.scale.set(sc * stretch, sc, 1);
      nd.mesh.material.opacity = nd.appear * dim * (on ? 1 : base);
      nd.edge.material.opacity = (on ? 0.75 : nd.slot.echo ? 0.06 : 0.14) * nd.appear * dim;
    }

    const bu = this.backdrop.material.uniforms;
    bu.uAlpha.value = ft * 0.96; bu.uTime.value = t;
    this.backdrop.visible = ft > 0;
    if (this.focus) this.updateFocus(dt);
    this.renderer.render(this.scene, this.camera);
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
    const m = this.focusMesh;
    m.position.lerpVectors(f.from.pos, to, e);
    m.quaternion.slerpQuaternions(f.from.quat, this.camera.quaternion, e);
    m.scale.set(lerp(f.from.scale.x, fit * f.aspect * f.zoom, e), lerp(f.from.scale.y, fit * f.zoom, e), 1);
    if (f.dir < 0 && f.t === 0) {
      f.node.group.visible = true;
      m.visible = false; this.focus = null;
    }
  }
}
