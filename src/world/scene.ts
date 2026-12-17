import * as THREE from "three";
import type { CentreStats, Programme } from "@shared/schemas";

export interface SceneHandlers {
  onSelect: (id: string | null) => void;
  onInbox: () => void;
  /** Screen position (px) just above the guide's head, called every frame while the guide is visible. */
  onGuideScreen?: (x: number, y: number) => void;
}

export type GuideTarget = "inbox" | { centre: string };

const SPACING = 9.5;
const INBOX_ID = "__inbox";
const REDUCED = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const SKIN = [0xf1c9a0, 0xd9a066, 0xb87a4b, 0x8d5a3a];
const HAIR = [0x3a2a22, 0x2b2b2b, 0x7a4a2a, 0xc98b3a];
const SHIRT = [0x5f9ea0, 0xe8a33a, 0xef86a8, 0x6f8fd6, 0x9bc46b];

/** Centres alternate north and south of the road; each side is centred on x = 0. */
export function layout(n: number): [number, number][] {
  const north = Math.ceil(n / 2);
  const south = Math.floor(n / 2);
  return Array.from({ length: n }, (_, k) => {
    const side = k % 2 === 0 ? -1 : 1;
    const i = Math.floor(k / 2);
    const m = side === -1 ? north : south;
    return [(i - (m - 1) / 2) * SPACING, side * 5] as [number, number];
  });
}

const lambert = (c: number) => new THREE.MeshLambertMaterial({ color: c });
function box(w: number, h: number, d: number, mat: THREE.Material | THREE.Material[] | number, x: number, y: number, z: number, parent: THREE.Object3D, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof mat === "number" ? lambert(mat) : mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function srgb(t: THREE.Texture) {
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function checkerTexture() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#f0c99a"; g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#e8bd88"; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
  const t = srgb(new THREE.CanvasTexture(cv));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 3.5);
  t.magFilter = THREE.NearestFilter;
  return t;
}
function crossTexture() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#d8bf9a"; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "#c4a67c"; g.lineWidth = 6;
  for (let i = -128; i < 256; i += 24) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke(); }
  g.strokeStyle = "#fff8e2"; g.lineWidth = 8; g.strokeRect(6, 6, 116, 116);
  g.lineWidth = 14; g.lineCap = "round"; g.beginPath();
  g.moveTo(38, 38); g.lineTo(90, 90); g.moveTo(90, 38); g.lineTo(38, 90); g.stroke();
  return srgb(new THREE.CanvasTexture(cv));
}

function makeKid(i: number) {
  const g = new THREE.Group();
  box(0.42, 0.5, 0.3, SHIRT[i % 5], 0, 0.45, 0, g);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), lambert(SKIN[i % 4]));
  head.position.set(0, 0.95, 0); head.castShadow = true; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), lambert(HAIR[(i * 3) % 4]));
  hair.position.set(0, 0.97, 0.02); hair.castShadow = true; g.add(hair);
  box(0.12, 0.3, 0.12, 0x4a3426, -0.12, 0.05, -0.12, g);
  box(0.12, 0.3, 0.12, 0x4a3426, 0.12, 0.05, -0.12, g);
  return { g, head };
}

/** Pip, the tour guide: a friendlier figure with a cap, a badge and arms that can wave. */
function makeGuide() {
  const g = new THREE.Group();
  box(0.14, 0.35, 0.14, 0x4a3426, -0.12, 0.2, 0, g);
  box(0.14, 0.35, 0.14, 0x4a3426, 0.12, 0.2, 0, g);
  box(0.5, 0.6, 0.34, 0xe0603f, 0, 0.65, 0, g);
  box(0.16, 0.16, 0.04, 0xfff8e2, 0.12, 0.72, 0.19, g, false);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), lambert(0xd9a066));
  head.position.y = 1.3; head.castShadow = true; g.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), lambert(0x5f9ea0));
  cap.position.y = 1.33; cap.castShadow = true; g.add(cap);
  box(0.36, 0.05, 0.22, 0x4a8486, 0, 1.33, 0.28, g, false);
  const arm = (side: number) => {
    const a = new THREE.Group();
    a.position.set(side * 0.34, 0.92, 0);
    box(0.12, 0.5, 0.12, 0xe0603f, 0, -0.22, 0, a);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), lambert(0xd9a066));
    hand.position.y = -0.5; a.add(hand);
    g.add(a);
    return a;
  };
  const wrap = new THREE.Group();
  wrap.add(g);
  wrap.scale.setScalar(1.15);
  return { root: wrap, body: g, left: arm(-1), right: arm(1) };
}

interface Pin { id: string; el: HTMLDivElement; pos: THREE.Vector3; group: THREE.Group }
interface Courier { g: THREE.Group; path: THREE.Vector3[]; seg: number; target: string }

export class WorldScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-10, 10, 10, -10, -100, 200);
  private target = new THREE.Vector3();
  private goal = new THREE.Vector3();
  private zoom = 1;
  private zoomGoal = 1;
  private root = new THREE.Group();
  private pins: Pin[] = [];
  private groups = new Map<string, THREE.Group>();
  private bobbers: { head: THREE.Mesh; ph: number; sp: number }[] = [];
  private tiles: { m: THREE.Mesh; ph: number }[] = [];
  private couriers: Courier[] = [];
  private guide: ReturnType<typeof makeGuide> | null = null;
  private guideWaypoints: THREE.Vector3[] = [];
  private guideWaving = false;
  private guideWalking = false;
  private bounce = new Map<string, number>();
  private inbox = new THREE.Group();
  private inboxPos = new THREE.Vector3(16, 0, 0);
  private extent = { x: 18, z: 14 };
  private ray = new THREE.Raycaster();
  private clock = new THREE.Clock();
  private slabMats: THREE.Material[];
  private crossTex = crossTexture();
  private hover: string | null = null;
  private selected: string | null = null;
  private down: { x: number; y: number } | null = null;
  private dragged = false;
  private raf = 0;
  private ro: ResizeObserver;
  private disposers: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private labels: HTMLElement, private h: SceneHandlers) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(0x86b86a);

    this.scene.add(new THREE.HemisphereLight(0xfff4dd, 0x7a9e5e, 1.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.9);
    sun.position.set(14, 26, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 90 });
    this.scene.add(sun);

    const side = lambert(0xc9a06a);
    this.slabMats = [side, side, new THREE.MeshLambertMaterial({ map: checkerTexture() }), lambert(0xa88050), side, side];

    this.buildGround();
    this.buildInbox();
    this.scene.add(this.root, this.inbox);
    this.bind();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.loop();
  }

  /* ---------- static world ---------- */

  private buildGround() {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), lambert(0x86b86a));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(90, 2.4), lambert(0x6f6a72));
    road.rotation.x = -Math.PI / 2; road.position.y = 0.02; road.receiveShadow = true;
    this.scene.add(road);
    for (let x = -42; x <= 42; x += 3) box(1.4, 0.03, 0.12, 0xf3ecd6, x, 0.04, 0, this.scene, false);
    const tree = (x: number, z: number, s = 1) => {
      const g = new THREE.Group();
      box(0.35 * s, s, 0.35 * s, 0x8a5a3a, 0, 0.5 * s, 0, g);
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.1 * s, 2.2 * s, 7), lambert(0x3f8a4a)); c1.position.y = 2 * s; c1.castShadow = true; g.add(c1);
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.8 * s, 1.6 * s, 7), lambert(0x4a9b55)); c2.position.y = 3 * s; c2.castShadow = true; g.add(c2);
      g.position.set(x, 0, z); this.scene.add(g);
    };
    const rock = (x: number, z: number, s = 1) => {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7 * s, 0), lambert(0x8d8a90));
      m.position.set(x, 0.35 * s, z); m.scale.y = 0.7; m.castShadow = true; m.receiveShadow = true; this.scene.add(m);
    };
    [[-26, -9, 1.1], [-25, 4, 0.9], [26, -10, 1], [27, 5, 1.2], [-22, 12, 1], [22, 11, 1.1], [0, 15, 0.9], [-1, -15, 1], [-14, 13, 0.9], [13, -14, 1]].forEach(([x, z, s]) => tree(x, z, s));
    [[-20, -1, 1], [21, 1.5, 1.2], [-8, 13, 0.8], [9, 14, 1], [4, -14, 1]].forEach(([x, z, s]) => rock(x, z, s));
  }

  private buildInbox() {
    const g = this.inbox;
    g.userData.id = INBOX_ID;
    box(5, 0.25, 5, 0xc9a06a, 0, 0.125, 0, g);
    box(4.2, 2.2, 3.8, 0x5f9ea0, 0, 1.35, -0.2, g);
    box(4.6, 0.3, 4.2, 0xe0603f, 0, 2.6, -0.2, g);
    box(1, 1.4, 0.1, 0xfff8e2, 0, 0.95, 1.75, g);
    box(0.7, 0.7, 0.1, 0xef86a8, -1.4, 1.5, 1.75, g);
    box(0.7, 0.7, 0.1, 0xef86a8, 1.4, 1.5, 1.75, g);
    // paper pile outside the door
    for (let i = 0; i < 3; i++) box(0.9, 0.12, 0.7, i % 2 ? 0xfff8e2 : 0xf3ead0, 1.9, 0.31 + i * 0.13, 2.6, g);
    this.pins.push(this.makePin(INBOX_ID, g, 4, '<div class="tag inbox"><span class="dot inbox-dot"></span><div><b>Inbox</b><br><small>Drop files here</small></div></div><div class="stem"></div>'));
  }

  private makePin(id: string, group: THREE.Group, y: number, html: string): Pin {
    const el = document.createElement("div");
    el.className = "pin";
    el.innerHTML = html;
    el.addEventListener("click", () => (id === INBOX_ID ? this.h.onInbox() : this.h.onSelect(id)));
    this.labels.appendChild(el);
    return { id, el, group, pos: new THREE.Vector3(group.position.x, y, group.position.z) };
  }

  /* ---------- data-driven centres ---------- */

  setProgramme(p: Programme) {
    for (const pin of this.pins.filter((x) => x.id !== INBOX_ID)) pin.el.remove();
    this.pins = this.pins.filter((x) => x.id === INBOX_ID);
    this.root.clear();
    this.groups.clear();
    this.bobbers = [];
    this.tiles = [];
    const spots = layout(p.centres.length);
    const maxSide = Math.max(1, Math.ceil(p.centres.length / 2));
    this.inboxPos.set(Math.max(16, ((maxSide - 1) / 2) * SPACING + 12), 0, 0);
    this.inbox.position.copy(this.inboxPos);
    this.pins.find((x) => x.id === INBOX_ID)!.pos.set(this.inboxPos.x, 4, 0);
    this.extent = { x: this.inboxPos.x + 4, z: 14 };
    p.centres.forEach((c, i) => this.buildCentre(c, spots[i], i));
    if (this.selected && !this.groups.has(this.selected)) this.select(null);
  }

  private buildCentre(c: CentreStats, [x, z]: [number, number], index: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.userData.id = c.id;
    const wall = index % 2 ? 0xd9744a : 0xe0603f;
    const desk = index % 2 ? 0xb69ad6 : 0xef86a8;
    box(8, 0.25, 7, this.slabMats, 0, 0.125, 0, g);
    box(8, 0.9, 0.3, wall, 0, 0.7, -3.35, g);
    box(0.3, 0.9, 7, 0x5f9ea0, -3.85, 0.7, 0, g);
    for (let i = -3; i <= 3; i += 2) box(0.14, 0.95, 0.14, 0x9b6b45, i, 1.6, -3.35, g);
    for (let i = -3; i <= 3; i += 3) box(0.14, 0.95, 0.14, 0x9b6b45, -3.85, 1.6, i, g);
    box(8, 0.12, 0.2, 0x9b6b45, 0, 2.1, -3.35, g);
    box(0.2, 0.12, 7, 0x9b6b45, -3.85, 2.1, 0, g);

    // one figure per about 9 enrolled children, up to six
    const slots: [number, number][] = [[-2.6, -1.7], [0, -1.7], [2.6, -1.7], [-2.6, 0.7], [0, 0.7], [2.6, 0.7]];
    const n = Math.min(6, Math.ceil(c.enrolled / 9));
    for (let i = 0; i < n; i++) {
      const [dx, dz] = slots[i];
      const d = new THREE.Group();
      box(1.7, 0.12, 0.95, desk, 0, 0.85, 0, d);
      [[-0.75, -0.4], [0.75, -0.4], [-0.75, 0.4], [0.75, 0.4]].forEach(([lx, lz]) => box(0.08, 0.8, 0.08, 0x6b5a63, lx, 0.4, lz, d));
      box(0.5, 0.12, 0.34, 0xfff8e2, -0.45, 0.97, 0, d);
      box(0.5, 0.12, 0.34, 0xe8e0c8, -0.43, 1.09, 0.02, d);
      d.position.set(dx, 0.25, dz);
      g.add(d);
      box(0.6, 0.1, 0.6, 0xef86a8, dx, 0.75, dz + 0.85, g);
      box(0.6, 0.55, 0.1, 0xef86a8, dx, 1.05, dz + 1.15, g);
      box(0.1, 0.5, 0.1, 0x6b5a63, dx, 0.5, dz + 0.85, g);
      const kid = makeKid(i + c.name.length);
      kid.g.position.set(dx, 0.75, dz + 0.85);
      g.add(kid.g);
      this.bobbers.push({ head: kid.head, ph: Math.random() * 6, sp: 1.2 + Math.random() * 0.8 });
    }

    // one cross tile per about 5 children without both scores, so any gap shows at least one
    const nx = Math.min(4, Math.ceil(c.missingScores / 5));
    for (let i = 0; i < nx; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.95), new THREE.MeshLambertMaterial({ map: this.crossTex, transparent: true }));
      m.position.set(-3 + i * 2, 0.28, 2.7);
      m.rotation.y = Math.PI / 4;
      m.receiveShadow = true;
      g.add(m);
      this.tiles.push({ m, ph: i });
    }

    const ol = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.08, 7.5), new THREE.MeshBasicMaterial({ color: 0xfff8e2, transparent: true, opacity: 0 }));
    ol.position.y = 0.04;
    g.add(ol);
    g.userData.ol = ol;
    this.root.add(g);
    this.groups.set(c.id, g);

    const sessions = c.sessionsPlanned > 0 ? `${c.sessionsHeld}/${c.sessionsPlanned} sessions` : "no sessions logged";
    const pin = this.makePin(c.id, g, 3.1, `<div class="tag"><span class="dot h-${c.health}"></span><div><b></b><br><small>${sessions}</small></div></div><div class="stem"></div>`);
    pin.el.querySelector("b")!.textContent = c.name;
    pin.el.classList.toggle("sel", c.id === this.selected);
    this.pins.push(pin);
  }

  /* ---------- public controls ---------- */

  select(id: string | null) {
    this.selected = id;
    this.pins.forEach((p) => p.el.classList.toggle("sel", p.id === id));
    if (id && this.groups.has(id)) {
      const g = this.groups.get(id)!;
      this.goal.set(g.position.x + 3, 0, g.position.z - 1);
      this.zoomGoal = 1.25;
    } else {
      this.goal.set(this.inboxPos.x > 20 ? 4 : 0, 0, 0);
      this.zoomGoal = 1;
    }
  }

  zoomBy(f: number) { this.zoomGoal = Math.max(0.5, Math.min(2, this.zoomGoal * f)); }

  /* ---------- tour guide ---------- */

  private guideSpot(t: GuideTarget): THREE.Vector3 {
    if (t !== "inbox") {
      const g = this.groups.get(t.centre);
      if (g) return new THREE.Vector3(g.position.x + 4.9, 0.1, g.position.z);
    }
    return new THREE.Vector3(this.inboxPos.x - 3.6, 0.1, 3.2);
  }

  guideShow(visible: boolean) {
    if (!visible) {
      if (this.guide) this.scene.remove(this.guide.root);
      this.guide = null;
      this.guideWaypoints = [];
      return;
    }
    if (!this.guide) {
      this.guide = makeGuide();
      this.guide.root.position.copy(this.guideSpot("inbox"));
      this.guide.root.rotation.y = Math.PI / 4;
      this.scene.add(this.guide.root);
    }
  }

  /** Walks the guide to a place, keeping to the road so it never cuts through a building. */
  guideGoto(t: GuideTarget, instant = false) {
    if (!this.guide) this.guideShow(true);
    const g = this.guide!.root;
    const spot = this.guideSpot(t);
    if (instant) { g.position.copy(spot); this.guideWaypoints = []; return; }
    const pts: THREE.Vector3[] = [];
    if (Math.abs(g.position.z) > 1.6) pts.push(new THREE.Vector3(g.position.x, 0.1, 0));
    pts.push(new THREE.Vector3(spot.x, 0.1, 0));
    pts.push(spot);
    this.guideWaypoints = pts;
  }

  guideWave(on: boolean) { this.guideWaving = on; }

  /** Sends courier figures from the Inbox to each centre that just received data. */
  pulse(ids: string[]) {
    if (REDUCED) { ids.forEach((id) => this.bounce.set(id, 1)); return; }
    ids.forEach((id, k) => {
      const g = this.groups.get(id);
      if (!g) return;
      const side = g.position.z < 0 ? -1 : 1;
      const kid = makeKid(k + 2);
      const paper = box(0.5, 0.14, 0.4, 0xfff8e2, 0, 0.85, 0.3, kid.g, false);
      paper.rotation.y = 0.3;
      const start = new THREE.Vector3(this.inboxPos.x - 3 - k * 0.8, 0.1, 0.4 * side);
      kid.g.position.copy(start);
      kid.g.scale.setScalar(0.9);
      this.scene.add(kid.g);
      this.couriers.push({ g: kid.g, seg: 0, target: id, path: [new THREE.Vector3(g.position.x, 0.1, 0.4 * side), new THREE.Vector3(g.position.x, 0.3, side * 2.4)] });
    });
  }

  /* ---------- interaction ---------- */

  private bind() {
    const on = <K extends keyof HTMLElementEventMap>(t: HTMLElement, ev: K, fn: (e: HTMLElementEventMap[K]) => void, opt?: AddEventListenerOptions) => {
      t.addEventListener(ev, fn as EventListener, opt);
      this.disposers.push(() => t.removeEventListener(ev, fn as EventListener));
    };
    on(this.canvas, "pointerdown", (e) => { this.down = { x: e.clientX, y: e.clientY }; this.dragged = false; this.canvas.setPointerCapture(e.pointerId); });
    on(this.canvas, "pointermove", (e) => {
      if (this.down) {
        const dx = e.clientX - this.down.x, dy = e.clientY - this.down.y;
        if (Math.hypot(dx, dy) > 4) this.dragged = true;
        if (this.dragged) {
          const k = this.viewHeight() / this.canvas.clientHeight, s = Math.SQRT1_2;
          this.goal.x -= dx * s * k + dy * s * k * 1.42;
          this.goal.z += dx * s * k - dy * s * k * 1.42;
          this.goal.x = Math.max(-this.extent.x, Math.min(this.extent.x, this.goal.x));
          this.goal.z = Math.max(-this.extent.z, Math.min(this.extent.z, this.goal.z));
          this.target.copy(this.goal);
          this.down = { x: e.clientX, y: e.clientY };
        }
      } else {
        this.hover = this.pick(e);
        this.canvas.classList.toggle("hover", !!this.hover);
      }
    });
    on(this.canvas, "pointerup", (e) => {
      if (!this.dragged) {
        const id = this.pick(e);
        if (id === INBOX_ID) this.h.onInbox();
        else if (id) this.h.onSelect(id);
        else if (this.selected) this.h.onSelect(null);
      }
      this.down = null;
    });
    on(this.canvas, "wheel", (e) => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });
  }

  private pick(e: PointerEvent): string | null {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.cam);
    const hit = this.ray.intersectObjects([...this.root.children, this.inbox], true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData.id) o = o.parent;
    return o ? (o.userData.id as string) : null;
  }

  /* ---------- frame loop ---------- */

  private viewHeight() {
    const asp = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    return Math.max(30, 34 / asp) / this.zoom;
  }

  private frame() {
    const asp = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    const H = this.viewHeight();
    Object.assign(this.cam, { left: (-H * asp) / 2, right: (H * asp) / 2, top: H / 2, bottom: -H / 2 });
    this.cam.updateProjectionMatrix();
    this.cam.position.set(this.target.x + 22, 22, this.target.z + 22);
    this.cam.lookAt(this.target);
  }

  private resize() {
    this.renderer.setSize(this.canvas.clientWidth, this.canvas.clientHeight, false);
    this.frame();
  }

  private loop = () => {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const t = this.clock.elapsedTime;
    this.target.lerp(this.goal, 0.08);
    this.zoom += (this.zoomGoal - this.zoom) * 0.08;
    this.frame();

    this.groups.forEach((g, id) => {
      const on = id === this.selected || id === this.hover;
      const b = this.bounce.get(id) ?? 0;
      if (b > 0) this.bounce.set(id, Math.max(0, b - dt * 2));
      const lift = (on ? 0.25 : 0) + Math.sin(b * Math.PI) * 0.35;
      g.position.y += (lift - g.position.y) * 0.2;
      const ol = g.userData.ol as THREE.Mesh;
      const mat = ol.material as THREE.MeshBasicMaterial;
      mat.opacity += ((id === this.selected ? 0.9 : on ? 0.5 : 0) - mat.opacity) * 0.2;
    });

    if (!REDUCED) {
      this.bobbers.forEach((b) => {
        b.head.position.y = 0.95 + Math.sin(t * b.sp + b.ph) * 0.025;
        b.head.rotation.x = 0.25 + Math.sin(t * b.sp * 0.7 + b.ph) * 0.08;
      });
      this.tiles.forEach((x) => ((x.m.material as THREE.MeshLambertMaterial).opacity = 0.75 + Math.sin(t * 2 + x.ph) * 0.25));
    }

    this.couriers = this.couriers.filter((c) => {
      const to = c.path[c.seg];
      const dir = to.clone().sub(c.g.position);
      const step = 7 * dt;
      if (dir.length() <= step) {
        c.g.position.copy(to);
        if (++c.seg >= c.path.length) { this.scene.remove(c.g); this.bounce.set(c.target, 1); return false; }
      } else {
        dir.normalize();
        c.g.position.addScaledVector(dir, step);
        c.g.rotation.y = Math.atan2(dir.x, dir.z);
        c.g.position.y = 0.1 + Math.abs(Math.sin(t * 14)) * 0.08;
      }
      return true;
    });

    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const v = new THREE.Vector3();

    if (this.guide) {
      const { root, body, left, right } = this.guide;
      const to = this.guideWaypoints[0];
      this.guideWalking = !!to;
      if (to) {
        const dir = to.clone().sub(root.position);
        dir.y = 0;
        const step = 7 * dt;
        if (dir.length() <= step) { root.position.copy(to); this.guideWaypoints.shift(); }
        else {
          dir.normalize();
          root.position.addScaledVector(dir, step);
          root.rotation.y = Math.atan2(dir.x, dir.z);
        }
      } else {
        // Arrived: turn to face the camera.
        const d = Math.atan2(Math.sin(Math.PI / 4 - root.rotation.y), Math.cos(Math.PI / 4 - root.rotation.y));
        root.rotation.y += d * 0.15;
      }
      if (!REDUCED) {
        body.position.y = this.guideWalking ? Math.abs(Math.sin(t * 12)) * 0.07 : Math.sin(t * 2) * 0.02;
        left.rotation.x = this.guideWalking ? Math.sin(t * 12) * 0.7 : 0;
        if (this.guideWaving && !this.guideWalking) { right.rotation.z = -(2.5 + Math.sin(t * 9) * 0.35); right.rotation.x = 0; }
        else { right.rotation.z = 0; right.rotation.x = this.guideWalking ? -Math.sin(t * 12) * 0.7 : 0; }
      } else {
        right.rotation.z = this.guideWaving ? -2.5 : 0;
      }
      v.set(root.position.x, root.position.y + 2.15, root.position.z).project(this.cam);
      this.h.onGuideScreen?.((v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h);
    }
    for (const p of this.pins) {
      v.set(p.pos.x, p.pos.y + p.group.position.y, p.pos.z).project(this.cam);
      p.el.style.left = `${(v.x * 0.5 + 0.5) * w}px`;
      p.el.style.top = `${(-v.y * 0.5 + 0.5) * h}px`;
    }
    this.renderer.render(this.scene, this.cam);
    this.raf = requestAnimationFrame(this.loop);
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.disposers.forEach((d) => d());
    this.pins.forEach((p) => p.el.remove());
    this.renderer.dispose();
  }
}
