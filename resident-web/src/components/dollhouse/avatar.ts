import * as THREE from 'three';

// ตัวละคร (Avatar) แบบ low-poly ทำจากรูปทรงพื้นฐาน — เป็นตัวแทนชั่วคราว (placeholder) เปลี่ยนเป็นโมเดล GLB ได้ภายหลัง
// ท่าทาง: ยืนหายใจ (idle) · เดิน (walk) · โบกมือ/กดสวิตช์ (interact)

export interface AvatarStyle { skin: string; shirt: string; pants: string; hair: string; hairStyle: 'short' | 'long' | 'bun' | 'cap' | 'bald' }
export const AVATAR_PRESETS: { key: string; label: string; style: AvatarStyle }[] = [
  { key: 'a', label: 'สบายๆ', style: { skin: '#f2c7a5', shirt: '#ff7a45', pants: '#3b4a6b', hair: '#2b1d16', hairStyle: 'short' } },
  { key: 'b', label: 'ผมยาว', style: { skin: '#f6d2b8', shirt: '#f4f1ea', pants: '#6b4a36', hair: '#3a2418', hairStyle: 'long' } },
  { key: 'c', label: 'มวยผม', style: { skin: '#e8b48f', shirt: '#2f9e8f', pants: '#2b2b30', hair: '#1c1410', hairStyle: 'bun' } },
  { key: 'd', label: 'หมวกแก๊ป', style: { skin: '#c98e66', shirt: '#4a6cf7', pants: '#33363d', hair: '#ff6b35', hairStyle: 'cap' } },
  { key: 'e', label: 'คุณตา', style: { skin: '#f0c4a0', shirt: '#9c6b4a', pants: '#5b5f66', hair: '#d9d6d0', hairStyle: 'short' } },
  { key: 'f', label: 'เรียบหรู', style: { skin: '#d9a47c', shirt: '#1f1f24', pants: '#1f1f24', hair: '#2b1d16', hairStyle: 'bald' } },
];
export const DEFAULT_STYLE = AVATAR_PRESETS[0].style;

const M = (c: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o });

export class Avatar {
  readonly root = new THREE.Group();
  floor = 1;
  private body = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private head = new THREE.Group();
  private t = 0;
  private path: { x: number; z: number; floor: number }[] = [];
  private onArrive: (() => void) | null = null;
  private interactT = 0;
  private walking = 0; // 0..1 ผสมท่าเดิน
  private shadow: THREE.Mesh;

  constructor(style: AvatarStyle = DEFAULT_STYLE) {
    this.root.add(this.body);
    this.body.add(this.legL, this.legR, this.armL, this.armR, this.head);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.012;
    this.root.add(this.shadow);
    this.setStyle(style);
    this.root.scale.setScalar(0.95);
  }

  setStyle(s: AvatarStyle) {
    for (const g of [this.legL, this.legR, this.armL, this.armR, this.head]) { g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); g.clear(); }
    this.body.children.filter((c) => (c as THREE.Mesh).isMesh).forEach((c) => this.body.remove(c));
    const skin = M(s.skin); const shirt = M(s.shirt); const pants = M(s.pants); const hair = M(s.hair, { roughness: 0.9 });
    const shoe = M('#2a2a2e');
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
    };
    // ขา (หมุนจากสะโพก)
    for (const [leg, x] of [[this.legL, -0.09], [this.legR, 0.09]] as const) {
      leg.position.set(x, 0.72, 0);
      mesh(new THREE.CapsuleGeometry(0.075, 0.5, 4, 8), pants, 0, -0.33, 0, leg);
      mesh(new THREE.BoxGeometry(0.13, 0.08, 0.22), shoe, 0, -0.68, 0.04, leg);
    }
    // ลำตัว
    mesh(new THREE.CapsuleGeometry(0.19, 0.42, 4, 12), shirt, 0, 1.0, 0, this.body).scale.set(1, 1, 0.72);
    // แขน (หมุนจากหัวไหล่)
    for (const [arm, x] of [[this.armL, -0.26], [this.armR, 0.26]] as const) {
      arm.position.set(x, 1.22, 0);
      mesh(new THREE.CapsuleGeometry(0.06, 0.42, 4, 8), shirt, 0, -0.24, 0, arm);
      mesh(new THREE.SphereGeometry(0.065, 10, 8), skin, 0, -0.52, 0, arm);
    }
    // หัว
    this.head.position.set(0, 1.5, 0);
    mesh(new THREE.SphereGeometry(0.17, 20, 16), skin, 0, 0, 0, this.head);
    for (const x of [-0.06, 0.06]) mesh(new THREE.SphereGeometry(0.022, 8, 6), M('#1c1410'), x, 0.02, 0.155, this.head);
    if (s.hairStyle === 'short' || s.hairStyle === 'long' || s.hairStyle === 'bun') {
      const cap = mesh(new THREE.SphereGeometry(0.182, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 0.015, -0.01, this.head);
      cap.rotation.x = -0.25;
    }
    if (s.hairStyle === 'long') mesh(new THREE.CapsuleGeometry(0.15, 0.22, 4, 10), hair, 0, -0.14, -0.09, this.head).scale.set(1.1, 1, 0.55);
    if (s.hairStyle === 'bun') mesh(new THREE.SphereGeometry(0.08, 12, 10), hair, 0, 0.17, -0.1, this.head);
    if (s.hairStyle === 'cap') {
      mesh(new THREE.SphereGeometry(0.185, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, 0, 0.02, 0, this.head);
      mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 16, 1, false, -Math.PI / 2, Math.PI), hair, 0, 0.03, 0.08, this.head);
    }
  }

  /** เดินไปตามจุด (เปลี่ยนชั้นได้: จุดที่ floor ต่างจากปัจจุบันจะ "ขึ้นบันได" ทันที) */
  walk(points: { x: number; z: number; floor: number }[], onArrive?: () => void) {
    this.path = points.slice();
    this.onArrive = onArrive || null;
  }
  get busy() { return this.path.length > 0; }
  interact() { this.interactT = 1.4; }

  update(dt: number) {
    this.t += dt;
    const p = this.root.position;
    const next = this.path[0];
    if (next) {
      if (next.floor !== this.floor) { this.floor = next.floor; p.set(next.x, 0, next.z); this.path.shift(); }
      else {
        const dx = next.x - p.x; const dz = next.z - p.z; const dist = Math.hypot(dx, dz);
        const step = 1.5 * dt;
        if (dist <= step) { p.x = next.x; p.z = next.z; this.path.shift(); if (!this.path.length) { const cb = this.onArrive; this.onArrive = null; cb?.(); } }
        else {
          p.x += (dx / dist) * step; p.z += (dz / dist) * step;
          const want = Math.atan2(dx, dz);
          let diff = want - this.root.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          this.root.rotation.y += diff * Math.min(1, dt * 10);
        }
      }
    }
    this.walking += ((this.path.length ? 1 : 0) - this.walking) * Math.min(1, dt * 8);
    const sw = Math.sin(this.t * 9) * 0.6 * this.walking;
    this.legL.rotation.x = sw; this.legR.rotation.x = -sw;
    this.armL.rotation.x = -sw * 0.8; this.armR.rotation.x = sw * 0.8;
    this.body.position.y = Math.abs(Math.sin(this.t * 9)) * 0.04 * this.walking + Math.sin(this.t * 2) * 0.008 * (1 - this.walking);
    this.head.rotation.y = Math.sin(this.t * 0.7) * 0.25 * (1 - this.walking);
    if (this.interactT > 0) {
      this.interactT -= dt;
      this.armR.rotation.x = -2.6;
      this.armR.rotation.z = 0.35 + Math.sin(this.t * 14) * 0.35;
    } else this.armR.rotation.z = 0;
  }

  dispose() {
    this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this.root.removeFromParent();
  }
}
