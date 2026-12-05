// บ้านไอโซเมตริกแสดงการไหลของพลังงาน: แดด → แผงโซลาร์ → บ้าน / ขายคืนการไฟฟ้า · การไฟฟ้า → บ้าน · แบตเตอรี่ · รถ EV
// เส้นที่มีอนุภาควิ่ง = มีพลังงานไหลจริงในชั่วโมงนั้น (จากข้อมูลมิเตอร์) · แบต/EV ที่ยังไม่เชื่อมต่อแสดงเป็นสีจาง ไม่มีเส้น
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export interface Flows { solarToHome: number; solarToGrid: number; gridToHome: number; battery: boolean; ev: boolean }
export type AnchorKey = 'solar' | 'home' | 'grid' | 'battery' | 'ev';
export type AnchorCb = (pos: Record<AnchorKey, { x: number; y: number }>) => void;

const mat = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05, ...o });

interface Flow { curve: THREE.CatmullRomCurve3; tube: THREE.Mesh; dots: THREE.Mesh[]; speed: number; active: boolean }

export class EnergyScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private frame = 0;
  private t = 0;
  private flows: Record<'solarToHome' | 'solarToGrid' | 'gridToHome', Flow>;
  private dim: { battery: THREE.Object3D; ev: THREE.Object3D };
  private sun: THREE.Mesh;
  private anchors: Record<AnchorKey, THREE.Vector3> = {
    solar: new THREE.Vector3(-0.6, 4.8, -0.4), home: new THREE.Vector3(-3.4, 2.6, 1.8),
    grid: new THREE.Vector3(5.1, 5.2, -1.5), battery: new THREE.Vector3(2.6, 2.4, -0.4), ev: new THREE.Vector3(4.6, 1.5, 4.4),
  };
  private ro: ResizeObserver;
  private disposed = false;
  private v = new THREE.Vector3();

  constructor(private host: HTMLElement, private onAnchors: AnchorCb, light: boolean) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);
    this.camera = new THREE.OrthographicCamera(-6, 6, 4, -4, 0.1, 100);
    this.camera.position.set(11, 10, 12);
    this.camera.lookAt(0.6, 1.4, 0.6);

    this.scene.add(new THREE.HemisphereLight(light ? 0xffffff : 0xf1ece6, light ? 0xeadfd4 : 0x1c1c20, light ? 1.25 : 0.9));
    const key = new THREE.DirectionalLight(light ? 0xfff1d6 : 0xffe2c0, light ? 2.2 : 1.6);
    key.position.set(-6, 14, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
    this.scene.add(key);

    const C = light
      ? { ground: 0xfbf6f1, ground2: 0xefe5dc, wall: 0xffffff, wall2: 0xf1ebe5, roof: 0x2e3140, trim: 0xf2d6c4, path: 0xeee3d9, grass: 0xd5ecd9 }
      : { ground: 0x232327, ground2: 0x18181b, wall: 0xe8e3dd, wall2: 0xc9c3bd, roof: 0x1b1b1f, trim: 0xff8a4c, path: 0x34343a, grass: 0x34503f };
    const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, o: THREE.MeshStandardMaterialParameters = {}, r = 0.06, parent: THREE.Object3D = this.scene) => {
      const g = Math.min(w, h, d) > r * 2.2 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
      const m = new THREE.Mesh(g, mat(color, o)); m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };

    // พื้น
    box(13, 0.35, 10.5, C.ground2, 0.6, -0.35, 0.6, {}, 0.3);
    box(12.6, 0.06, 10.1, C.ground, 0.6, 0, 0.6, { roughness: 1 }, 0);
    box(3.4, 0.04, 3.2, C.grass, -4, 0.06, 3.2, {}, 0);
    box(2.2, 0.04, 6, C.path, 2.8, 0.06, 2.4, {}, 0);

    // ตัวบ้าน + หลังคาจั่ว
    box(5, 2.6, 4, C.wall, -1.2, 0.06, 0, {}, 0.05);
    box(5.1, 0.12, 4.1, C.trim, -1.2, 2.62, 0, {}, 0.03);
    const roofShape = new THREE.Shape(); roofShape.moveTo(-2.35, 0); roofShape.lineTo(0, 1.7); roofShape.lineTo(2.35, 0); roofShape.lineTo(-2.35, 0);
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 5.4, bevelEnabled: false });
    const roof = new THREE.Mesh(roofGeo, mat(C.roof, { roughness: 0.6 }));
    roof.rotation.y = Math.PI / 2; roof.position.set(-3.9, 2.74, 0); roof.castShadow = true; this.scene.add(roof);
    // แผงโซลาร์บนหลังคาด้านหน้า (เอียงตามหลังคา)
    const panels = new THREE.Group();
    const slope = Math.atan2(1.7, 2.35);
    panels.position.set(-1.2, 2.74 + 0.85, 1.17); panels.rotation.x = slope;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.05, 0.9), mat(0x1f3a78, { metalness: 0.55, roughness: 0.25, emissive: 0x1b3a8a, emissiveIntensity: light ? 0.15 : 0.35 }));
      p.position.set(-1.65 + i * 1.1, 0.06, -0.5 + j * 0.95); panels.add(p);
      const grid = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.05, 0.06, 0.9)), new THREE.LineBasicMaterial({ color: 0x9ec2ff, transparent: true, opacity: 0.5 }));
      grid.position.copy(p.position); panels.add(grid);
    }
    this.scene.add(panels);
    // หน้าต่าง/ประตู (เรืองแสงอุ่น)
    const glow = { emissive: 0xffc46b, emissiveIntensity: light ? 0.55 : 1.1 };
    for (const [x, y] of [[-2.6, 1.2], [-0.9, 1.2], [0.6, 1.2]]) box(0.9, 0.85, 0.05, 0xffe2a8, x, y, 2.02, glow, 0.02);
    box(0.8, 1.6, 0.06, 0x8b6a52, -2.6 + 0.9 * 0 + 1.85, 0.06, 2.02, {}, 0.02);
    box(0.05, 0.85, 0.9, 0xffe2a8, 1.32, 1.2, 0.2, glow, 0.02);

    // แบตเตอรี่ติดผนังด้านข้าง
    const battery = new THREE.Group();
    box(0.75, 1.25, 0.3, light ? 0xffffff : 0xf2efeb, 0, 0, 0, {}, 0.08, battery);
    box(0.12, 0.5, 0.02, 0x7fe0b0, 0, 0.45, 0.16, { emissive: 0x7fe0b0, emissiveIntensity: 0.8 }, 0, battery);
    battery.position.set(1.55, 0.4, 1.5); battery.rotation.y = Math.PI / 2; this.scene.add(battery);

    // ที่จอด + รถ EV + ที่ชาร์จ
    const ev = new THREE.Group();
    box(1.9, 0.5, 3.6, 0x6ec1d6, 0, 0.25, 0, { metalness: 0.4, roughness: 0.35 }, 0.18, ev);
    box(1.6, 0.5, 1.8, 0x6ec1d6, 0, 0.72, -0.15, { metalness: 0.4, roughness: 0.35 }, 0.18, ev);
    box(1.62, 0.38, 1.7, 0x1c2a4a, 0, 0.78, -0.15, { transparent: true, opacity: 0.7 }, 0.12, ev);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 18), mat(0x1a1830));
      wh.rotation.z = Math.PI / 2; wh.position.set(sx * 0.9, 0.32, sz * 1.15); ev.add(wh);
    }
    box(0.3, 1.1, 0.25, light ? 0xffffff : 0xe8e3dd, 1.4, 0, -1.6, {}, 0.06, ev);
    ev.position.set(2.8, 0.06, 3.2); this.scene.add(ev);

    // เสาไฟฟ้า + สาย
    box(0.18, 5, 0.18, 0x8b7a68, 5.2, 0.06, -1.5, {}, 0.02);
    box(1.6, 0.12, 0.12, 0x8b7a68, 5.2, 4.6, -1.5, {}, 0.02);
    const wire = new THREE.CatmullRomCurve3([new THREE.Vector3(4.6, 4.65, -1.5), new THREE.Vector3(3, 3.9, -1), new THREE.Vector3(1.3, 2.7, -0.6)]);
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(wire, 30, 0.02, 6), mat(0x44444a)));

    // ต้นไม้
    for (const [x, z, s] of [[-5, 4, 1], [-4.2, -3.2, 0.8], [5.8, 4.2, 0.9]] as const) {
      box(0.16, 0.7 * s, 0.16, 0x7a5a45, x, 0.06, z, {}, 0.02);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7 * s, 1), mat(light ? 0x8fcf9c : 0x4f7a68, { flatShading: true }));
      crown.position.set(x, 1.25 * s, z); crown.castShadow = true; this.scene.add(crown);
    }

    // ดวงอาทิตย์
    this.sun = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), mat(0xffd36b, { emissive: 0xffb84a, emissiveIntensity: 1.4 }));
    this.sun.position.set(-3.5, 7.2, -3); this.scene.add(this.sun);

    // เส้นพลังงาน
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const mk = (pts: THREE.Vector3[], color: number): Flow => {
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.035, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45 }));
      this.scene.add(tube);
      const dots = Array.from({ length: 6 }, () => {
        const d = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color }));
        this.scene.add(d); return d;
      });
      return { curve, tube, dots, speed: 0.2, active: false };
    };
    this.flows = {
      solarToHome: mk([P(-1.2, 4.2, 0.6), P(-1.9, 3.6, 1.6), P(-2.2, 2.2, 2.2), P(-1.4, 1.4, 2.3)], 0xffb000),
      solarToGrid: mk([P(-0.2, 4.4, 0.2), P(1.8, 4.6, -0.6), P(3.6, 4.7, -1.2), P(4.6, 4.65, -1.5)], 0x22b8a6),
      gridToHome: mk([P(4.6, 4.6, -1.5), P(3.2, 3.8, -1.0), P(1.6, 2.6, -0.2), P(1.3, 1.6, 0.6)], 0x8b5cf6),
    };
    this.dim = { battery, ev };

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.loop();
  }

  setFlows(f: Flows) {
    const max = Math.max(f.solarToHome, f.solarToGrid, f.gridToHome, 0.1);
    for (const k of ['solarToHome', 'solarToGrid', 'gridToHome'] as const) {
      const fl = this.flows[k]; const v = f[k];
      fl.active = v > 0.02;
      fl.speed = 0.12 + 0.35 * (v / max);
      fl.tube.visible = fl.active;
      fl.dots.forEach((d) => { d.visible = fl.active; });
    }
    this.sun.visible = f.solarToHome + f.solarToGrid > 0.02;
    const fade = (o: THREE.Object3D, on: boolean) => o.traverse((m) => {
      const mm = (m as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (mm && 'opacity' in mm) { mm.transparent = !on; mm.opacity = on ? 1 : 0.35; }
    });
    fade(this.dim.battery, f.battery);
    fade(this.dim.ev, f.ev);
  }

  private resize() {
    const w = this.host.clientWidth || 1; const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    const view = aspect > 1.2 ? 5.2 : 6.6 / Math.max(aspect, 0.6);
    this.camera.left = -view * aspect; this.camera.right = view * aspect; this.camera.top = view; this.camera.bottom = -view;
    this.camera.updateProjectionMatrix();
  }

  private loop = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    this.t += 1 / 60;
    for (const fl of Object.values(this.flows)) {
      if (!fl.active) continue;
      fl.dots.forEach((d, i) => { d.position.copy(fl.curve.getPointAt(((this.t * fl.speed) + i / fl.dots.length) % 1)); });
    }
    this.sun.scale.setScalar(1 + Math.sin(this.t * 2) * 0.04);
    this.renderer.render(this.scene, this.camera);
    // ตำแหน่งป้ายบนจอ (px)
    const w = this.host.clientWidth; const h = this.host.clientHeight;
    const out = {} as Record<AnchorKey, { x: number; y: number }>;
    for (const [k, p] of Object.entries(this.anchors) as [AnchorKey, THREE.Vector3][]) {
      this.v.copy(p).project(this.camera);
      out[k] = { x: (this.v.x * 0.5 + 0.5) * w, y: (-this.v.y * 0.5 + 0.5) * h };
    }
    this.onAnchors(out);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mt = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mt)) mt.forEach((x) => x.dispose()); else mt?.dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
