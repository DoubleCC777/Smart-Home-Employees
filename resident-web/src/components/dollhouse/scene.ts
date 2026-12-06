// บ้าน 3D แบบตุ๊กตา (Dollhouse) วาดจากผังห้องของหลังบ้าน — ไม่ต้องมีไฟล์โมเดล
// หมุน/ซูม/แตะห้องได้ · ผนังฝั่งที่หันหากล้องจะลดลงอัตโนมัติ (แบบ The Sims) · เปลี่ยนชั้น · ซ่อน/แสดงหลังคา
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import gsap from 'gsap';
import type { Device, Room } from '@/types';
import type { FloorView } from '@/stores/house';
import { buildPiece, isOpening, type FurnitureItem } from './furniture';
import { Avatar, type AvatarStyle } from './avatar';

export const FLOOR_H = 3.0;
const WALL_H = 2.8;
const WALL_T = 0.14;
const LOW_WALL = 0.9;

const C = {
  extWall: 0x2e2e33, extWallTop: 0x45454c, intWall: 0xeae5df, wood: 0x9a7556, woodDark: 0x5e4535, tile: 0xc9c4be,
  tileDark: 0x9b958f, rug: 0xe0703f, sofa: 0xd8cbbd, fabric: 0xff8a4c, white: 0xf2efeb, dark: 0x26262a, metal: 0x9aa0a8,
  glass: 0x8dd8e8, platform: 0x1c1c20, grass: 0x34503f, path: 0x3a3a40, tree: 0x4f7a5a, tree2: 0x6a8f72, trunk: 0x5e4535,
  lampWarm: 0xffb36b, hover: 0xff6b35, select: 0xffa45c, pillow: 0xfbf7f2, edge: 0xffa45c,
};

export interface MarkerTarget { el: HTMLElement; device: Device }
export interface DollhouseEvents {
  onSelectRoom: (roomId: string | null) => void;
  onHoverRoom?: (roomId: string | null) => void;
}

interface WallInfo { mesh: THREE.Mesh; normal: THREE.Vector3; exterior: boolean; floor: number; current: number; line?: { h: boolean; at: number; from: number; to: number } }

const mat = (color: number, opts: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...opts });

export class Dollhouse {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private houseGroup = new THREE.Group();
  private floorGroups = new Map<number, THREE.Group>();
  private roomSlabs = new Map<string, THREE.Mesh>();
  private roomEdges = new Map<string, THREE.LineSegments>();
  private roomFloor = new Map<string, number>();
  private pickables: THREE.Object3D[] = [];
  private walls: WallInfo[] = [];
  private roof: THREE.Group | null = null;
  private roomLights: THREE.PointLight[] = [];
  private markers: MarkerTarget[] = [];
  private center = new THREE.Vector3();
  private homeOffset = new THREE.Vector3(15, 14, 17);
  private hovered: string | null = null;
  private selected: string | null = null;
  private floorView: FloorView = 'all';
  private frame = 0;
  private downAt = { x: 0, y: 0, t: 0 };
  private resizeObs: ResizeObserver;
  private mobile: boolean;
  private tmp = new THREE.Vector3();
  private disposed = false;

  constructor(private container: HTMLElement, private events: DollhouseEvents) {
    this.mobile = window.matchMedia('(pointer: coarse)').matches || container.clientWidth < 700;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.mobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !this.mobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 300);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 48;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = 1.28;
    this.controls.screenSpacePanning = true;
    this.controls.rotateSpeed = 0.7;
    this.controls.zoomSpeed = 0.9;

    this.setupLights();
    this.scene.add(this.houseGroup);

    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointerleave', this.onPointerLeave);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.loop();
  }

  // ------------------------------------------------------------------ สร้างฉาก
  private setupLights() {
    this.scene.add(new THREE.HemisphereLight(0xf2ece6, 0x1c1a18, 1.1));
    this.scene.add(new THREE.AmbientLight(0x8a8580, 0.35));
    const sun = new THREE.DirectionalLight(0xfff0dc, 1.6);
    sun.position.set(14, 22, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -18; sun.shadow.camera.right = 18; sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -18;
    sun.shadow.bias = -0.0008;
    this.scene.add(sun, sun.target);
    const rim = new THREE.DirectionalLight(0xffd2b0, 0.35);
    rim.position.set(-12, 8, -10);
    this.scene.add(rim);
  }

  private add(parent: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, roomId?: string) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = !this.mobile;
    m.receiveShadow = true;
    if (roomId) { m.userData.roomId = roomId; this.pickables.push(m); }
    parent.add(m);
    return m;
  }
  private box(parent: THREE.Object3D, w: number, h: number, d: number, color: number, x: number, y: number, z: number, roomId?: string, round = 0.04, extra: THREE.MeshStandardMaterialParameters = {}) {
    const g = round > 0 && Math.min(w, h, d) > round * 2.2 ? new RoundedBoxGeometry(w, h, d, 2, round) : new THREE.BoxGeometry(w, h, d);
    return this.add(parent, g, mat(color, extra), x, y + h / 2, z, roomId);
  }

  /** furniture: รายการที่ลูกบ้านจัดเอง · null = วางเฟอร์นิเจอร์ให้อัตโนมัติตามประเภทห้อง */
  private autoFurniture = true;
  // ---------- ตัวละคร (Avatar): อยู่นอกกลุ่มบ้าน จึงไม่หายเวลาวาดบ้านใหม่ · ตามความสูง/การซ่อนของชั้นที่ยืนอยู่
  private avatar: Avatar | null = null;
  private clock = new THREE.Clock();
  private roomsData: Room[] = [];
  private furnitureData: FurnitureItem[] | null = null;
  private foot = { w: 10, d: 8 };
  setAvatar(style: AvatarStyle | null) {
    if (!style) { this.avatar?.dispose(); this.avatar = null; return; }
    if (this.avatar) { this.avatar.setStyle(style); return; }
    this.avatar = new Avatar(style);
    this.scene.add(this.avatar.root);
    this.placeAvatarHome();
  }
  private placeAvatarHome() {
    if (!this.avatar) return;
    const r = this.roomsData.find((x) => x.floor === 1 && x.kind === 'living') || this.roomsData.find((x) => x.floor === 1) || this.roomsData[0];
    this.avatar.floor = r?.floor || 1;
    this.avatar.root.position.set(r ? r.x + r.w * 0.55 : this.foot.w / 2, 0, r ? r.z + r.d * 0.6 : this.foot.d / 2);
  }
  /** เดินไปกลางห้อง (ข้ามชั้นผ่านบันได/โถง) แล้วทำท่ากดสวิตช์ถ้า interact */
  walkToRoom(roomId: string, interact = false, onArrive?: () => void) {
    const a = this.avatar; const r = this.roomsData.find((x) => x.id === roomId);
    if (!a || !r) { onArrive?.(); return; }
    const target = { x: r.x + r.w * (0.4 + Math.random() * 0.2), z: r.z + r.d * (0.45 + Math.random() * 0.2), floor: r.floor };
    const pts: { x: number; z: number; floor: number }[] = [];
    if (r.floor !== a.floor) {
      const st = (f: number) => {
        const s = this.furnitureData?.find((x) => x.kind === 'stairs' && x.floor === f);
        if (s) return { x: s.x, z: s.z };
        const h = this.roomsData.find((x) => x.floor === f && x.kind === 'hall');
        return h ? { x: h.x + h.w / 2, z: h.z + h.d / 2 } : null;
      };
      const here = st(a.floor) || { x: a.root.position.x, z: a.root.position.z };
      pts.push({ ...here, floor: a.floor }, { ...(st(r.floor) || here), floor: r.floor });
    }
    pts.push(target);
    a.walk(pts, () => { if (interact) a.interact(); onArrive?.(); });
  }
  avatarInteract() { this.avatar?.interact(); }
  private updateAvatar() {
    const a = this.avatar; if (!a) return;
    const dt = Math.min(this.clock.getDelta(), 0.1);
    a.update(dt);
    const g = this.floorGroups.get(a.floor) || this.floorGroups.get(1);
    a.root.position.y = g ? g.position.y : 0;
    a.root.visible = !!g && g.visible && (this.floorView === 'all' || a.floor <= this.floorView);
  }
  private customOpenings = false; // มีประตู/หน้าต่างที่วางเอง → ไม่สร้างหน้าต่าง/ประตูอัตโนมัติ
  setData(rooms: Room[], devices: Device[], footprint: { w: number; d: number }, furniture: FurnitureItem[] | null = null) {
    this.clearHouse();
    this.autoFurniture = !furniture;
    this.roomsData = rooms; this.furnitureData = furniture; this.foot = { w: footprint.w || 10, d: footprint.d || 8 };
    if (this.avatar && !this.floorGroups.size && !rooms.some((r) => r.floor === this.avatar!.floor)) this.placeAvatarHome();
    this.customOpenings = !!furniture?.some((f) => isOpening(f.kind));
    const W = footprint.w || 10;
    const D = footprint.d || 8;
    this.center.set(W / 2, 1.6, D / 2);
    this.buildGround(W, D);

    const floors = [...new Set(rooms.map((r) => r.floor))].sort();
    for (const f of floors) {
      const g = new THREE.Group();
      g.position.y = (f - 1) * FLOOR_H;
      g.userData.floor = f;
      this.floorGroups.set(f, g);
      this.houseGroup.add(g);
      const list = rooms.filter((r) => r.floor === f);
      for (const r of list) this.buildRoom(g, r);
      this.buildWalls(g, f, list, W, D, f === 1);
    }
    if (furniture) this.placeFurniture(furniture, rooms);
    this.buildRoof(W, D, Math.max(...floors, 1));
    this.buildDeviceProps(devices, rooms);
    this.applyFloorView(this.floorView, false);
    this.resetView(false);
  }

  private buildGround(W: number, D: number) {
    const g = new THREE.Group();
    g.userData.ground = true;
    const pad = 3.2;
    this.box(g, W + pad * 2, 0.5, D + pad * 2, C.platform, W / 2, -0.62, D / 2, undefined, 0.2);
    this.box(g, W + pad * 2 - 0.3, 0.1, D + pad * 2 - 0.3, C.grass, W / 2, -0.14, D / 2, undefined, 0.04, { roughness: 1 });
    // ทางเดินหน้าบ้าน + ที่จอดรถ
    this.box(g, 1.6, 0.06, pad, C.path, W * 0.42, -0.06, D + pad / 2, undefined, 0);
    this.box(g, 3.2, 0.06, pad - 0.4, C.path, W * 0.82, -0.06, D + pad / 2 - 0.2, undefined, 0);
    // ต้นไม้และไฟสวน
    const trees: [number, number, number][] = [[-1.8, -1.4, 1.1], [W + 1.6, -1.2, 0.9], [-1.9, D + 1.8, 1.0], [W + 1.9, D * 0.45, 0.8], [W * 0.15, D + 2.2, 0.7]];
    for (const [x, z, s] of trees) {
      this.add(g, new THREE.CylinderGeometry(0.08 * s, 0.12 * s, 0.9 * s, 8), mat(C.trunk), x, 0.4 * s, z);
      this.add(g, new THREE.IcosahedronGeometry(0.75 * s, 1), mat(C.tree, { flatShading: true }), x, 1.25 * s, z);
      this.add(g, new THREE.IcosahedronGeometry(0.5 * s, 1), mat(C.tree2, { flatShading: true }), x + 0.25 * s, 1.75 * s, z - 0.1);
    }
    const lampMat = mat(C.lampWarm, { emissive: C.lampWarm, emissiveIntensity: 2.2 });
    for (let i = 0; i < 6; i += 1) {
      const x = i % 2 ? W * 0.42 + 1.05 : W * 0.42 - 1.05;
      const z = D + 0.6 + Math.floor(i / 2) * 1.1;
      this.add(g, new THREE.SphereGeometry(0.07, 10, 8), lampMat, x, 0.08, z);
    }
    this.houseGroup.add(g);
  }

  private roomFloorColor(kind: Room['kind']) {
    if (kind === 'kitchen' || kind === 'bathroom') return C.tile;
    if (kind === 'hall') return C.tileDark;
    return C.wood;
  }

  private buildRoom(g: THREE.Group, r: Room) {
    const cx = r.x + r.w / 2;
    const cz = r.z + r.d / 2;
    const slab = this.box(g, r.w - 0.02, 0.14, r.d - 0.02, this.roomFloorColor(r.kind), cx, -0.14, cz, r.id, 0);
    slab.userData.baseColor = this.roomFloorColor(r.kind);
    this.roomSlabs.set(r.id, slab);
    this.roomFloor.set(r.id, r.floor);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(r.w - 0.1, 0.02, r.d - 0.1)),
      new THREE.LineBasicMaterial({ color: C.select, transparent: true, opacity: 0.95 }),
    );
    edges.position.set(cx, 0.02, cz);
    edges.visible = false;
    g.add(edges);
    this.roomEdges.set(r.id, edges);

    if (this.autoFurniture) this.buildFurniture(g, r);
  }

  /** เฟอร์นิเจอร์ที่จัดเอง: ตำแหน่งเมตร + หมุน · แตะชิ้นไหนก็เลือกห้องที่ชิ้นนั้นอยู่ */
  private placeFurniture(items: FurnitureItem[], rooms: Room[]) {
    for (const it of items) {
      const g = this.floorGroups.get(it.floor) || this.floorGroups.get(1);
      if (!g) continue;
      const piece = buildPiece(it.kind, it.color, !this.mobile);
      piece.position.set(it.x, 0, it.z);
      piece.rotation.y = -(it.rot || 0) * Math.PI / 180;
      const room = rooms.find((r) => r.floor === it.floor && it.x >= r.x && it.x <= r.x + r.w && it.z >= r.z && it.z <= r.z + r.d);
      if (room) piece.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.userData.roomId = room.id; this.pickables.push(o); } });
      // ประตู/หน้าต่าง: ติดกับผนังที่อยู่ใต้ ให้ยุบลงพร้อมผนังเวลาผนังหันหากล้อง · ผนังกั้นห้องเตี้ย → ย่อตามความสูงผนัง
      if (isOpening(it.kind)) {
        const wall = this.walls.find((w) => w.floor === it.floor && w.line && (w.line.h
          ? Math.abs(it.z - w.line.at) < 0.2 && it.x >= w.line.from - 0.1 && it.x <= w.line.to + 0.1
          : Math.abs(it.x - w.line.at) < 0.2 && it.z >= w.line.from - 0.1 && it.z <= w.line.to + 0.1));
        if (wall) {
          piece.position.set(it.x - wall.mesh.position.x, 0, it.z - wall.mesh.position.z);
          if (!wall.exterior) piece.scale.y = LOW_WALL / WALL_H;
          wall.mesh.add(piece);
          continue;
        }
      }
      g.add(piece);
    }
  }

  /** เฟอร์นิเจอร์แบบ low-poly ตามชนิดห้อง (ตำแหน่งเป็นสัดส่วนของห้อง) */
  private buildFurniture(g: THREE.Group, r: Room) {
    const id = r.id;
    const at = (fx: number, fz: number) => [r.x + fx * r.w, r.z + fz * r.d] as const;
    const b = (w: number, h: number, d: number, color: number, fx: number, y: number, fz: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
      const [x, z] = at(fx, fz);
      return this.box(g, w, h, d, color, x, y, z, id, 0.05, extra);
    };
    const s = Math.min(r.w, r.d) / 5; // ย่อขยายตามขนาดห้อง
    switch (r.kind) {
      case 'living': {
        b(r.w * 0.6, 0.02, r.d * 0.45, C.rug, 0.5, 0, 0.55, { roughness: 1 });
        b(2.4 * s, 0.45, 0.9 * s, C.sofa, 0.45, 0, 0.82);
        b(2.4 * s, 0.55, 0.22, C.sofa, 0.45, 0.4, Math.min(0.97, 0.82 + (0.38 * s) / r.d));
        b(0.9 * s, 0.32, 0.6 * s, C.woodDark, 0.45, 0, 0.55);
        b(1.8 * s, 0.45, 0.4, C.dark, 0.45, 0, 0.08);
        b(1.5 * s, 0.85, 0.06, 0x111022, 0.45, 0.6, 0.06, { emissive: 0x3b3570, emissiveIntensity: 0.6 });
        b(0.35, 0.35, 0.35, C.white, 0.92, 0, 0.85);
        const [px, pz] = at(0.92, 0.85);
        this.add(g, new THREE.IcosahedronGeometry(0.32, 1), mat(C.tree, { flatShading: true }), px, 0.75, pz, id);
        break;
      }
      case 'dining': {
        b(1.6 * s, 0.75, 0.9 * s, C.wood, 0.5, 0, 0.5);
        for (const [fx, fz] of [[0.32, 0.5], [0.68, 0.5], [0.5, 0.25], [0.5, 0.75]] as const) b(0.42, 0.45, 0.42, C.fabric, fx, 0, fz);
        break;
      }
      case 'kitchen': {
        b(r.w * 0.85, 0.9, 0.6, C.white, 0.5, 0, 0.1);
        b(r.w * 0.85, 0.06, 0.64, C.dark, 0.5, 0.9, 0.1);
        b(0.75, 1.9, 0.7, C.metal, 0.88, 0, 0.12, { metalness: 0.4, roughness: 0.4 });
        b(1.4 * s, 0.9, 0.8 * s, C.white, 0.5, 0, 0.62);
        b(1.46 * s, 0.06, 0.86 * s, C.wood, 0.5, 0.9, 0.62);
        break;
      }
      case 'bedroom': {
        b(1.7 * s, 0.35, 2.1 * s, C.woodDark, 0.5, 0, 0.42);
        b(1.6 * s, 0.22, 2.0 * s, C.white, 0.5, 0.35, 0.42);
        b(1.62 * s, 0.08, 1.2 * s, C.fabric, 0.5, 0.57, 0.5);
        b(0.55 * s, 0.14, 0.32, C.pillow, 0.38, 0.57, 0.2);
        b(0.55 * s, 0.14, 0.32, C.pillow, 0.62, 0.57, 0.2);
        b(1.75 * s, 0.9, 0.12, C.woodDark, 0.5, 0, 0.06);
        b(0.45, 0.5, 0.45, C.wood, 0.18, 0, 0.16);
        b(0.45, 0.5, 0.45, C.wood, 0.82, 0, 0.16);
        b(1.2, 2.0, 0.6, C.white, 0.9, 0, 0.85);
        break;
      }
      case 'bathroom': {
        b(0.8, 0.55, 1.6 * s, C.white, 0.2, 0, 0.35);
        b(0.9, 0.8, 0.5, C.wood, 0.72, 0, 0.1);
        b(0.45, 0.4, 0.6, C.white, 0.78, 0, 0.72);
        break;
      }
      case 'hall': {
        // บันไดขึ้นชั้น 2
        const steps = 10;
        for (let i = 0; i < steps; i += 1) {
          const [x, z] = at(0.3, 0.9 - (i / steps) * 0.75);
          this.box(g, 0.95, 0.26 + i * 0.27, 0.32, C.woodDark, x, 0, z, id, 0);
        }
        b(0.35, 0.35, 0.35, C.white, 0.85, 0, 0.85);
        const [px, pz] = at(0.85, 0.85);
        this.add(g, new THREE.IcosahedronGeometry(0.3, 1), mat(C.tree2, { flatShading: true }), px, 0.72, pz, id);
        break;
      }
      case 'work': {
        b(1.5 * s, 0.75, 0.7, C.wood, 0.5, 0, 0.2);
        b(0.6, 0.38, 0.05, 0x111022, 0.5, 0.95, 0.12, { emissive: 0x8dd8e8, emissiveIntensity: 0.35 });
        b(0.5, 0.5, 0.5, C.dark, 0.5, 0, 0.45);
        b(0.4, 1.8, 1.2, C.woodDark, 0.92, 0, 0.6);
        break;
      }
      default:
        break;
    }
  }

  /** ผนัง: ผนังรอบนอกสูงเต็ม (ลดลงเมื่อหันหากล้อง) · ผนังกั้นห้องเตี้ย เพื่อมองเห็นข้างใน */
  private buildWalls(g: THREE.Group, floor: number, rooms: Room[], W: number, D: number, groundFloor: boolean) {
    const eps = 0.05;
    const seen = new Set<string>();
    const extMat = mat(C.extWall);
    const extTopMat = mat(C.extWallTop);
    const intMat = mat(C.intWall);
    const glassMat = mat(C.glass, { emissive: C.glass, emissiveIntensity: 0.25, transparent: true, opacity: 0.55, roughness: 0.1 });
    const doorMat = mat(C.woodDark);

    const addWall = (x1: number, z1: number, x2: number, z2: number, exterior: boolean, normal: THREE.Vector3, room: Room) => {
      const horizontal = Math.abs(z1 - z2) < eps;
      const len = horizontal ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
      const h = exterior ? WALL_H : LOW_WALL;
      const geo = new THREE.BoxGeometry(horizontal ? len + WALL_T : WALL_T, h, horizontal ? WALL_T : len + WALL_T);
      geo.translate(0, h / 2, 0); // ฐานผนังอยู่ที่พื้น → ย่อสเกลแกน y แล้วผนังลดลงจากด้านบน
      const m = new THREE.Mesh(geo, exterior ? extMat : intMat);
      m.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
      m.castShadow = !this.mobile;
      m.receiveShadow = true;
      g.add(m);
      if (exterior) {
        // ขอบบนสีอ่อน
        const cap = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? len + WALL_T : WALL_T + 0.02, 0.06, horizontal ? WALL_T + 0.02 : len + WALL_T), extTopMat);
        cap.position.y = h;
        m.add(cap);
        // หน้าต่าง (อัตโนมัติ — ถ้าลูกบ้านวางประตู/หน้าต่างเอง จะใช้ของที่วางแทน)
        const winW = Math.min(2.2, len * 0.45);
        if (!this.customOpenings && len > 1.6 && room.kind !== 'hall') {
          const win = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? winW : WALL_T + 0.04, 1.15, horizontal ? WALL_T + 0.04 : winW), glassMat);
          win.position.y = 1.55;
          m.add(win);
        }
        // ประตูหน้าบ้าน
        if (!this.customOpenings && groundFloor && room.kind === 'hall' && normal.z > 0) {
          const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, WALL_T + 0.05), doorMat);
          door.position.y = 1.05;
          m.add(door);
        }
      }
      this.walls.push({ mesh: m, normal, exterior, floor, current: 1, line: horizontal ? { h: true, at: z1, from: Math.min(x1, x2), to: Math.max(x1, x2) } : { h: false, at: x1, from: Math.min(z1, z2), to: Math.max(z1, z2) } });
    };

    for (const r of rooms) {
      const edges: [number, number, number, number, THREE.Vector3][] = [
        [r.x, r.z, r.x + r.w, r.z, new THREE.Vector3(0, 0, -1)],
        [r.x, r.z + r.d, r.x + r.w, r.z + r.d, new THREE.Vector3(0, 0, 1)],
        [r.x, r.z, r.x, r.z + r.d, new THREE.Vector3(-1, 0, 0)],
        [r.x + r.w, r.z, r.x + r.w, r.z + r.d, new THREE.Vector3(1, 0, 0)],
      ];
      for (const [x1, z1, x2, z2, n] of edges) {
        const key = [x1, z1, x2, z2].map((v) => v.toFixed(2)).join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        const exterior = (n.z < 0 && z1 < eps) || (n.z > 0 && z1 > D - eps) || (n.x < 0 && x1 < eps) || (n.x > 0 && x1 > W - eps);
        addWall(x1, z1, x2, z2, exterior, n, r);
      }
    }
  }

  private buildRoof(W: number, D: number, topFloor: number) {
    const roof = new THREE.Group();
    const y = topFloor * FLOOR_H - 0.05;
    this.box(roof, W + 0.6, 0.22, D + 0.6, C.extWall, W / 2, y, D / 2, undefined, 0.06);
    this.box(roof, W + 0.7, 0.35, 0.18, C.extWallTop, W / 2, y + 0.2, -0.25, undefined, 0.04);
    this.box(roof, W + 0.7, 0.35, 0.18, C.extWallTop, W / 2, y + 0.2, D + 0.25, undefined, 0.04);
    // แผงโซลาร์
    for (let i = 0; i < 4; i += 1) {
      this.box(roof, 1.1, 0.06, 1.7, 0x1c2a4a, W * 0.3 + i * 1.25, y + 0.24, D * 0.4, undefined, 0, { metalness: 0.6, roughness: 0.3, emissive: 0x24406e, emissiveIntensity: 0.25 });
    }
    roof.visible = false;
    this.roof = roof;
    this.houseGroup.add(roof);
  }

  /** หลอดไฟที่เปิดอยู่เรืองแสง + แสงอุ่นในห้อง (จำกัดจำนวนเพื่อให้ลื่นบนมือถือ) */
  private buildDeviceProps(devices: Device[], rooms: Room[]) {
    const floorOf = new Map(rooms.map((r) => [r.id, r.floor]));
    let lights = 0;
    for (const d of devices) {
      if (d.kind !== 'light') continue;
      const f = d.room_id ? floorOf.get(d.room_id) || 1 : 1;
      const g = this.floorGroups.get(f);
      if (!g) continue;
      const on = !!d.state.on && d.online;
      const color = new THREE.Color(typeof d.state.color === 'string' ? d.state.color : '#FFD8A8');
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), mat(on ? color.getHex() : 0x55555c, { emissive: on ? color.getHex() : 0x000000, emissiveIntensity: on ? 2.5 : 0 }));
      bulb.position.set(d.position.x, Math.min(d.position.y, WALL_H - 0.2), d.position.z);
      bulb.userData.roomId = d.room_id;
      g.add(bulb);
      if (on && lights < (this.mobile ? 3 : 6)) {
        const p = new THREE.PointLight(0xffc98a, 5 * (Number(d.state.brightness ?? 100) / 100), 6, 1.8);
        p.position.copy(bulb.position).y -= 0.3;
        g.add(p);
        this.roomLights.push(p);
        lights += 1;
      }
    }
  }

  private clearHouse() {
    this.houseGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mt = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mt)) mt.forEach((x) => x.dispose()); else mt?.dispose();
    });
    this.houseGroup.clear();
    this.floorGroups.clear();
    this.roomSlabs.clear();
    this.roomEdges.clear();
    this.roomFloor.clear();
    this.pickables = [];
    this.walls = [];
    this.roomLights = [];
    this.roof = null;
  }

  // ------------------------------------------------------------------ ควบคุมจากภายนอก
  setMarkers(list: MarkerTarget[]) { this.markers = list; }

  setFloor(view: FloorView) { this.applyFloorView(view, true); }

  private applyFloorView(view: FloorView, animate: boolean) {
    this.floorView = view;
    for (const [f, g] of this.floorGroups) {
      const show = view === 'all' || f <= view; // ดูชั้น 1 = ยกชั้น 2 ออก
      const targetY = (f - 1) * FLOOR_H + (show ? 0 : 3.5);
      if (show) g.visible = true;
      if (animate) {
        gsap.to(g.position, { y: targetY, duration: 0.55, ease: 'power3.out', onComplete: () => { g.visible = show; } });
      } else {
        g.position.y = targetY;
        g.visible = show;
      }
    }
    if (this.roof) this.roof.visible = this.roofOn && view === 'all';
    if (this.selected && !this.isRoomVisible(this.selected)) this.events.onSelectRoom(null);
  }

  private roofOn = false;
  setRoof(on: boolean) {
    this.roofOn = on;
    if (this.roof) this.roof.visible = on && this.floorView === 'all';
  }

  /** ชั้นบนสุดที่กำลังแสดง (ชั้นที่ต่ำกว่าถูกพื้นชั้นบนบังอยู่) */
  private topVisibleFloor() {
    const max = Math.max(...this.floorGroups.keys(), 1);
    return this.floorView === 'all' ? max : Math.min(this.floorView, max);
  }
  private isRoomVisible(roomId: string) { return (this.roomFloor.get(roomId) || 1) === this.topVisibleFloor(); }

  setSelected(roomId: string | null, focus = true) {
    this.selected = roomId;
    this.paintRooms();
    if (roomId && focus) this.focusRoom(roomId);
  }

  private paintRooms() {
    for (const [id, slab] of this.roomSlabs) {
      const m = slab.material as THREE.MeshStandardMaterial;
      const sel = id === this.selected;
      const hov = id === this.hovered;
      m.emissive.setHex(sel ? C.select : hov ? C.hover : 0x000000);
      m.emissiveIntensity = sel ? 0.35 : hov ? 0.45 : 0;
      const e = this.roomEdges.get(id);
      if (e) {
        e.visible = sel || hov;
        (e.material as THREE.LineBasicMaterial).color.setHex(sel ? C.select : C.edge);
      }
    }
  }

  focusRoom(roomId: string) {
    const slab = this.roomSlabs.get(roomId);
    if (!slab) return;
    const target = new THREE.Vector3();
    slab.getWorldPosition(target);
    target.y += 0.8;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const size = (slab.geometry as THREE.BoxGeometry).parameters;
    const dist = (Math.max(size.width, size.depth) * 1.5 + 9) * this.aspectFactor();
    const pos = target.clone().add(dir.multiplyScalar(dist));
    gsap.to(this.controls.target, { x: target.x, y: target.y, z: target.z, duration: 0.8, ease: 'power3.out' });
    gsap.to(this.camera.position, { x: pos.x, y: Math.max(pos.y, target.y + 5), z: pos.z, duration: 0.8, ease: 'power3.out' });
  }

  /** จอแคบ/แนวตั้งต้องถอยกล้องออกให้เห็นทั้งหลัง */
  private aspectFactor() {
    const a = this.camera.aspect || 1;
    return a < 1.15 ? Math.min(1.9, 1.2 / a) : 1;
  }

  resetView(animate = true) {
    const pos = this.center.clone().add(this.homeOffset.clone().multiplyScalar(1.12 * this.aspectFactor()));
    if (!animate) {
      this.controls.target.copy(this.center);
      this.camera.position.copy(pos);
      this.controls.update();
      return;
    }
    gsap.to(this.controls.target, { x: this.center.x, y: this.center.y, z: this.center.z, duration: 0.8, ease: 'power3.out' });
    gsap.to(this.camera.position, { x: pos.x, y: pos.y, z: pos.z, duration: 0.8, ease: 'power3.out' });
  }

  // ------------------------------------------------------------------ เมาส์ / นิ้ว
  private pick(ev: PointerEvent): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const visible = this.pickables.filter((o) => {
      let p: THREE.Object3D | null = o;
      while (p) { if (!p.visible) return false; p = p.parent; }
      return true;
    });
    const hit = this.raycaster.intersectObjects(visible, false)[0];
    return (hit?.object.userData.roomId as string) || null;
  }

  private onPointerMove = (ev: PointerEvent) => {
    if (ev.pointerType !== 'mouse' || ev.buttons) return;
    const id = this.pick(ev);
    if (id !== this.hovered) {
      this.hovered = id;
      this.renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
      this.paintRooms();
      this.events.onHoverRoom?.(id);
    }
  };
  private onPointerDown = (ev: PointerEvent) => { this.downAt = { x: ev.clientX, y: ev.clientY, t: performance.now() }; };
  private onPointerUp = (ev: PointerEvent) => {
    const moved = Math.hypot(ev.clientX - this.downAt.x, ev.clientY - this.downAt.y);
    if (moved > 8 || performance.now() - this.downAt.t > 600) return; // เป็นการหมุน/ลาก ไม่ใช่แตะ
    this.events.onSelectRoom(this.pick(ev));
  };
  private onPointerLeave = () => {
    if (this.hovered) { this.hovered = null; this.paintRooms(); this.events.onHoverRoom?.(null); }
  };

  // ------------------------------------------------------------------ วาดทุกเฟรม
  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private updateWalls() {
    const cam = this.camera.position;
    for (const w of this.walls) {
      if (!w.exterior) continue;
      const toCam = this.tmp.set(cam.x - w.mesh.position.x, 0, cam.z - w.mesh.position.z).normalize();
      const facing = toCam.dot(w.normal) > 0.25; // ผนังที่หันหากล้อง → ลดลง
      const target = facing ? 0.08 : 1;
      w.current += (target - w.current) * 0.18;
      w.mesh.scale.y = Math.max(0.04, w.current);
      w.mesh.visible = w.current > 0.05 || !facing;
    }
  }

  private updateMarkers() {
    if (!this.markers.length) return;
    const rect = this.renderer.domElement;
    const w = rect.clientWidth;
    const h = rect.clientHeight;
    for (const { el, device } of this.markers) {
      const f = device.room_id ? this.roomFloor.get(device.room_id) || 1 : 1;
      const group = this.floorGroups.get(f);
      const top = this.topVisibleFloor();
      const shown = !!group?.visible && (f === top || (device.kind === 'camera' && f <= top));
      if (!shown || !group) { el.style.opacity = '0'; el.style.pointerEvents = 'none'; continue; }
      this.tmp.set(device.position.x, device.position.y + group.position.y + 0.25, device.position.z).project(this.camera);
      const behind = this.tmp.z > 1;
      const x = (this.tmp.x * 0.5 + 0.5) * w;
      const y = (-this.tmp.y * 0.5 + 0.5) * h;
      el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.style.opacity = behind ? '0' : '1';
      el.style.pointerEvents = behind ? 'none' : 'auto';
    }
  }

  private loop = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    if (document.hidden) return;
    this.controls.update();
    this.updateWalls();
    this.updateAvatar();
    this.renderer.render(this.scene, this.camera);
    this.updateMarkers();
  };

  zoom(factor: number) {
    const dir = this.camera.position.clone().sub(this.controls.target);
    const len = THREE.MathUtils.clamp(dir.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    const pos = this.controls.target.clone().add(dir.setLength(len));
    gsap.to(this.camera.position, { x: pos.x, y: pos.y, z: pos.z, duration: 0.35, ease: 'power2.out' });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.avatar?.dispose(); this.avatar = null;
    this.resizeObs.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    this.clearHouse();
    this.controls.dispose();
    this.renderer.dispose();
    el.remove();
  }
}

