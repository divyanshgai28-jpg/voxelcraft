import * as THREE from 'three';
import { BlockId, isBlockSolid } from '../blocks/blockRegistry';
import { ItemId } from '../blocks/items';

export type MobKind = 'sheep' | 'pig' | 'chicken' | 'cow' | 'zombie' | 'creeper' | 'skeleton';

export interface MobHitResult {
  id: number;
  kind: MobKind;
  distance: number;
  x: number;
  y: number;
  z: number;
}

export interface MobDeathDrop {
  itemId: number;
  count: number;
  x: number;
  y: number;
  z: number;
  kind: MobKind;
}

interface MobPartRef {
  mesh: THREE.Mesh;
  baseMat: THREE.MeshLambertMaterial;
}

interface MobEntity {
  id: number;
  kind: MobKind;
  group: THREE.Group;
  legs: THREE.Mesh[];
  head: THREE.Group;
  parts: MobPartRef[];
  shadow: THREE.Mesh;
  x: number; y: number; z: number;
  renderX: number; renderY: number; renderZ: number;
  vy: number; vx: number; vz: number;
  yaw: number; targetYaw: number;
  speed: number;
  walkPhase: number;
  stateTimer: number;
  walking: boolean;
  homeX: number; homeZ: number;
  hp: number; maxHp: number;
  halfW: number; height: number;
  hurtTimer: number;
  deadTimer: number;
  attackCooldown: number;
  fuseTimer: number;
  hissed: boolean;
  onGround: boolean;
  jumpWait: boolean;
}

/**
 * Memory-lean living world mobs (v5):
 * - ALL BoxGeometry, CircleGeometry & materials cached & shared globally (ZERO per-mob GPU leaks!)
 * - Passive wildlife: Sheep, Pigs, Chickens, Cows (Raw Meats, Wool, Leather!)
 * - Hostile night threats: Zombies (melee), Creepers (sneak, hiss, swell & explode!), Skeletons (shoot arrows!)
 * - Soft contact blob shadows under every mob + smooth parabolic jumping
 */
export class MobSystem {
  private mobs: MobEntity[] = [];
  private nextId = 1;
  private root = new THREE.Group();
  private sunLight: THREE.DirectionalLight;
  private ambLight: THREE.HemisphereLight;
  private spawnTick = 0;

  // Shared GPU resource pools (dramatically lower RAM & VRAM on mobile/tablets!)
  private matCache = new Map<number, THREE.MeshLambertMaterial>();
  private geoCache = new Map<string, THREE.BoxGeometry>();
  private readonly hurtMat = new THREE.MeshLambertMaterial({ color: 0xff4848 });
  private readonly flashMat = new THREE.MeshLambertMaterial({ color: 0xfefefe });
  private readonly shadowGeo = new THREE.CircleGeometry(0.45, 10);
  private readonly shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });

  constructor(private readonly scene: THREE.Scene) {
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.35);
    this.ambLight = new THREE.HemisphereLight(0xaad0f5, 0x4b5f3d, 0.85);
    this.root.add(this.sunLight);
    this.root.add(this.ambLight);
    this.scene.add(this.root);
  }

  private getMat(hex: number): THREE.MeshLambertMaterial {
    let m = this.matCache.get(hex);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color: hex });
      this.matCache.set(hex, m);
    }
    return m;
  }

  private getBox(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `${w}x${h}x${d}`;
    let g = this.geoCache.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      this.geoCache.set(key, g);
    }
    return g;
  }

  private makePart(w: number, h: number, d: number, hex: number, parts: MobPartRef[]): THREE.Mesh {
    const baseMat = this.getMat(hex);
    const mesh = new THREE.Mesh(this.getBox(w, h, d), baseMat);
    parts.push({ mesh, baseMat });
    return mesh;
  }

  private buildMesh(kind: MobKind): {
    group: THREE.Group; legs: THREE.Mesh[]; head: THREE.Group; parts: MobPartRef[];
    halfW: number; height: number; maxHp: number; speed: number;
  } {
    const group = new THREE.Group();
    const parts: MobPartRef[] = [];
    const legs: THREE.Mesh[] = [];
    const head = new THREE.Group();

    if (kind === 'cow') {
      const body = this.makePart(0.84, 0.72, 1.24, 0x5c3c24, parts);
      body.position.set(0, 0.92, 0);
      group.add(body);
      const patch = this.makePart(0.86, 0.34, 0.5, 0xeeeae2, parts);
      patch.position.set(0, 1.08, -0.18);
      group.add(patch);
      head.position.set(0, 1.18, 0.72);
      head.add(this.makePart(0.46, 0.46, 0.44, 0x5c3c24, parts));
      const muzzle = this.makePart(0.32, 0.2, 0.1, 0xd8c3b4, parts);
      muzzle.position.set(0, -0.1, 0.24);
      const hornL = this.makePart(0.08, 0.18, 0.08, 0xd4cfc4, parts);
      hornL.position.set(-0.22, 0.28, -0.02);
      const hornR = this.makePart(0.08, 0.18, 0.08, 0xd4cfc4, parts);
      hornR.position.set(0.22, 0.28, -0.02);
      const eyeL = this.makePart(0.07, 0.06, 0.04, 0x1a1a1a, parts);
      eyeL.position.set(-0.14, 0.05, 0.22);
      const eyeR = this.makePart(0.07, 0.06, 0.04, 0x1a1a1a, parts);
      eyeR.position.set(0.14, 0.05, 0.22);
      head.add(muzzle, hornL, hornR, eyeL, eyeR);
      group.add(head);
      for (const [lx, lz] of [[-0.25, 0.42], [0.25, 0.42], [-0.25, -0.42], [0.25, -0.42]]) {
        const leg = this.makePart(0.22, 0.62, 0.22, 0x4b301c, parts);
        leg.position.set(lx, 0.31, lz);
        group.add(leg); legs.push(leg);
      }
      return { group, legs, head, parts, halfW: 0.48, height: 1.5, maxHp: 10, speed: 1.05 };
    }

    if (kind === 'sheep') {
      const body = this.makePart(0.72, 0.62, 1.05, 0xf2f0e8, parts);
      body.position.set(0, 0.72, 0);
      group.add(body);
      head.position.set(0, 0.9, 0.56);
      head.add(this.makePart(0.42, 0.4, 0.48, 0xd8c3b0, parts));
      const cap = this.makePart(0.45, 0.16, 0.34, 0xf2f0e8, parts);
      cap.position.set(0, 0.18, -0.05);
      const eyeL = this.makePart(0.08, 0.06, 0.04, 0x262626, parts);
      eyeL.position.set(-0.12, 0.04, 0.24);
      const eyeR = this.makePart(0.08, 0.06, 0.04, 0x262626, parts);
      eyeR.position.set(0.12, 0.04, 0.24);
      head.add(cap, eyeL, eyeR);
      group.add(head);
      for (const [lx, lz] of [[-0.2, 0.32], [0.2, 0.32], [-0.2, -0.32], [0.2, -0.32]]) {
        const leg = this.makePart(0.18, 0.44, 0.18, 0xd8c3b0, parts);
        leg.position.set(lx, 0.22, lz);
        group.add(leg); legs.push(leg);
      }
      return { group, legs, head, parts, halfW: 0.42, height: 1.25, maxHp: 8, speed: 1.15 };
    }

    if (kind === 'pig') {
      const body = this.makePart(0.68, 0.54, 0.96, 0xf0a6b0, parts);
      body.position.set(0, 0.56, 0);
      group.add(body);
      head.position.set(0, 0.72, 0.54);
      head.add(this.makePart(0.46, 0.44, 0.44, 0xf0a6b0, parts));
      const snout = this.makePart(0.24, 0.16, 0.1, 0xdc8591, parts);
      snout.position.set(0, -0.06, 0.24);
      const eyeL = this.makePart(0.07, 0.06, 0.04, 0x232323, parts);
      eyeL.position.set(-0.14, 0.06, 0.22);
      const eyeR = this.makePart(0.07, 0.06, 0.04, 0x232323, parts);
      eyeR.position.set(0.14, 0.06, 0.22);
      head.add(snout, eyeL, eyeR);
      group.add(head);
      for (const [lx, lz] of [[-0.2, 0.3], [0.2, 0.3], [-0.2, -0.3], [0.2, -0.3]]) {
        const leg = this.makePart(0.18, 0.34, 0.18, 0xf0a6b0, parts);
        leg.position.set(lx, 0.17, lz);
        group.add(leg); legs.push(leg);
      }
      return { group, legs, head, parts, halfW: 0.42, height: 1.0, maxHp: 10, speed: 1.3 };
    }

    if (kind === 'creeper') {
      const torso = this.makePart(0.5, 0.78, 0.28, 0x43a047, parts);
      torso.position.set(0, 0.9, 0);
      group.add(torso);
      const patch = this.makePart(0.52, 0.26, 0.3, 0x66bb6a, parts);
      patch.position.set(0, 1.05, 0);
      group.add(patch);
      head.position.set(0, 1.54, 0);
      head.add(this.makePart(0.5, 0.5, 0.5, 0x4caf50, parts));
      const eL = this.makePart(0.11, 0.11, 0.04, 0x111111, parts); eL.position.set(-0.12, 0.08, 0.25);
      const eR = this.makePart(0.11, 0.11, 0.04, 0x111111, parts); eR.position.set(0.12, 0.08, 0.25);
      const mC = this.makePart(0.12, 0.14, 0.04, 0x111111, parts); mC.position.set(0, -0.05, 0.25);
      const mL = this.makePart(0.08, 0.16, 0.04, 0x111111, parts); mL.position.set(-0.1, -0.14, 0.25);
      const mR = this.makePart(0.08, 0.16, 0.04, 0x111111, parts); mR.position.set(0.1, -0.14, 0.25);
      head.add(eL, eR, mC, mL, mR);
      group.add(head);
      for (const [lx, lz] of [[-0.14, 0.16], [0.14, 0.16], [-0.14, -0.16], [0.14, -0.16]]) {
        const leg = this.makePart(0.22, 0.5, 0.22, 0x388e3c, parts);
        leg.position.set(lx, 0.25, lz);
        group.add(leg); legs.push(leg);
      }
      return { group, legs, head, parts, halfW: 0.34, height: 1.82, maxHp: 16, speed: 1.65 };
    }

    if (kind === 'skeleton') {
      const torso = this.makePart(0.46, 0.72, 0.22, 0xd8d6cc, parts);
      torso.position.set(0, 1.08, 0);
      group.add(torso);
      head.position.set(0, 1.68, 0);
      head.add(this.makePart(0.46, 0.46, 0.46, 0xe8e5db, parts));
      const eL = this.makePart(0.1, 0.08, 0.04, 0x1c1c1c, parts); eL.position.set(-0.11, 0.02, 0.23);
      const eR = this.makePart(0.1, 0.08, 0.04, 0x1c1c1c, parts); eR.position.set(0.11, 0.02, 0.23);
      const mouth = this.makePart(0.22, 0.06, 0.04, 0x262626, parts); mouth.position.set(0, -0.11, 0.23);
      head.add(eL, eR, mouth);
      group.add(head);
      for (const ax of [-0.32, 0.32]) {
        const arm = this.makePart(0.12, 0.12, 0.62, 0xd8d6cc, parts);
        arm.position.set(ax, 1.28, 0.26);
        group.add(arm);
      }
      const bow = this.makePart(0.06, 0.48, 0.1, 0x8a5a2c, parts);
      bow.position.set(0.32, 1.26, 0.56);
      group.add(bow);
      for (const lx of [-0.12, 0.12]) {
        const leg = this.makePart(0.12, 0.72, 0.12, 0xcac8be, parts);
        leg.position.set(lx, 0.36, 0);
        group.add(leg); legs.push(leg);
      }
      return { group, legs, head, parts, halfW: 0.34, height: 1.92, maxHp: 14, speed: 1.7 };
    }

    if (kind === 'zombie') {
      const torso = this.makePart(0.56, 0.72, 0.3, 0x35697a, parts);
      torso.position.set(0, 1.08, 0);
      group.add(torso);
      head.position.set(0, 1.68, 0);
      head.add(this.makePart(0.48, 0.48, 0.48, 0x4f7c42, parts));
      const eL = this.makePart(0.08, 0.06, 0.04, 0x161c14, parts);
      eL.position.set(-0.11, 0.02, 0.24);
      const eR = this.makePart(0.08, 0.06, 0.04, 0x161c14, parts);
      eR.position.set(0.11, 0.02, 0.24);
      head.add(eL, eR);
      group.add(head);
      for (const ax of [-0.38, 0.38]) {
        const arm = this.makePart(0.2, 0.2, 0.62, 0x4f7c42, parts);
        arm.position.set(ax, 1.28, 0.28);
        group.add(arm);
      }
      for (const lx of [-0.14, 0.14]) {
        const leg = this.makePart(0.24, 0.72, 0.24, 0x3a3763, parts);
        leg.position.set(lx, 0.36, 0);
        group.add(leg); legs.push(leg);
      }
      return { group, legs, head, parts, halfW: 0.36, height: 1.92, maxHp: 16, speed: 1.85 };
    }

    // Chicken
    const body = this.makePart(0.38, 0.34, 0.46, 0xf5f5f2, parts);
    body.position.set(0, 0.38, 0);
    group.add(body);
    const wingL = this.makePart(0.06, 0.22, 0.34, 0xe4e4dc, parts);
    wingL.position.set(-0.22, 0.4, 0);
    const wingR = this.makePart(0.06, 0.22, 0.34, 0xe4e4dc, parts);
    wingR.position.set(0.22, 0.4, 0);
    group.add(wingL, wingR);
    head.position.set(0, 0.62, 0.18);
    head.add(this.makePart(0.24, 0.28, 0.24, 0xf5f5f2, parts));
    const beak = this.makePart(0.14, 0.08, 0.12, 0xf2b538, parts);
    beak.position.set(0, -0.02, 0.16);
    const wattle = this.makePart(0.08, 0.09, 0.06, 0xd93832, parts);
    wattle.position.set(0, -0.1, 0.14);
    const eyeL = this.makePart(0.04, 0.04, 0.03, 0x1f1f1f, parts);
    eyeL.position.set(-0.08, 0.05, 0.12);
    const eyeR = this.makePart(0.04, 0.04, 0.03, 0x1f1f1f, parts);
    eyeR.position.set(0.08, 0.05, 0.12);
    head.add(beak, wattle, eyeL, eyeR);
    group.add(head);
    for (const lx of [-0.08, 0.08]) {
      const leg = this.makePart(0.06, 0.24, 0.06, 0xf2b538, parts);
      leg.position.set(lx, 0.12, 0);
      group.add(leg); legs.push(leg);
    }
    return { group, legs, head, parts, halfW: 0.28, height: 0.78, maxHp: 4, speed: 1.5 };
  }

  private setHurtTint(m: MobEntity, mode: 'normal' | 'hurt' | 'flash'): void {
    for (const p of m.parts) {
      p.mesh.material = mode === 'hurt' ? this.hurtMat : mode === 'flash' ? this.flashMat : p.baseMat;
    }
  }

  clear(): void {
    for (const m of this.mobs) this.root.remove(m.group);
    this.mobs = [];
  }

  private spawnOne(kind: MobKind, wx: number, wy: number, wz: number): void {
    const built = this.buildMesh(kind);
    const yaw = Math.random() * Math.PI * 2;
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.position.set(0, 0.03, 0);
    shadow.scale.setScalar(built.halfW * 2.1);
    built.group.add(shadow);
    built.group.position.set(wx + 0.5, wy, wz + 0.5);
    built.group.rotation.y = yaw;
    this.root.add(built.group);
    this.mobs.push({
      id: this.nextId++,
      kind,
      group: built.group, legs: built.legs, head: built.head, parts: built.parts, shadow,
      x: wx + 0.5, y: wy, z: wz + 0.5,
      renderX: wx + 0.5, renderY: wy, renderZ: wz + 0.5,
      vx: 0, vy: 0, vz: 0,
      yaw, targetYaw: yaw,
      speed: built.speed,
      walkPhase: Math.random() * 6,
      stateTimer: 1 + Math.random() * 3,
      walking: Math.random() > 0.3,
      homeX: wx + 0.5, homeZ: wz + 0.5,
      hp: built.maxHp, maxHp: built.maxHp,
      halfW: built.halfW, height: built.height,
      hurtTimer: 0, deadTimer: 0, attackCooldown: 0,
      fuseTimer: 0, hissed: false,
      onGround: true, jumpWait: false,
    });
  }

  spawnAround(cx: number, cz: number, getBlock: (x: number, y: number, z: number) => number, count = 10): void {
    this.clear();
    const kinds: MobKind[] = ['cow', 'sheep', 'pig', 'chicken', 'cow', 'sheep'];
    let placed = 0;
    for (let attempt = 0; attempt < 110 && placed < count; attempt++) {
      const angle = attempt * 2.399 + Math.random() * 0.4;
      const dist = 5.5 + (attempt % 5) * 4.0 + Math.random() * 2.5;
      const wx = Math.floor(cx + Math.cos(angle) * dist);
      const wz = Math.floor(cz + Math.sin(angle) * dist);
      const gY = this.findSurface(wx, wz, getBlock);
      if (gY < 0) continue;
      this.spawnOne(kinds[placed % kinds.length], wx, gY + 1, wz);
      placed++;
    }
  }

  private findSurface(wx: number, wz: number, getBlock: (x: number, y: number, z: number) => number): number {
    for (let y = 116; y >= 62; y--) {
      const b = getBlock(wx, y, wz);
      if (b === BlockId.WATER) return -1;
      if (isBlockSolid(b) && b !== BlockId.OAK_LEAVES && b !== BlockId.SPRUCE_LEAVES) {
        if (!isBlockSolid(getBlock(wx, y + 1, wz)) && !isBlockSolid(getBlock(wx, y + 2, wz))) return y;
        return -1;
      }
    }
    return -1;
  }

  raycastMob(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist = 4.6): MobHitResult | null {
    const len = Math.hypot(dx, dy, dz);
    if (len === 0) return null;
    const ndx = dx / len, ndy = dy / len, ndz = dz / len;
    let best: MobHitResult | null = null;
    let bestT = maxDist;

    for (const m of this.mobs) {
      if (m.deadTimer > 0) continue;
      const pad = 0.14;
      const minX = m.x - m.halfW - pad, maxX = m.x + m.halfW + pad;
      const minY = m.y, maxY = m.y + m.height + 0.08;
      const minZ = m.z - m.halfW - pad, maxZ = m.z + m.halfW + pad;
      let tmin = 0, tmax = bestT;
      const slab = (o: number, d: number, mn: number, mx: number): boolean => {
        if (Math.abs(d) < 1e-6) return o >= mn && o <= mx;
        let t1 = (mn - o) / d, t2 = (mx - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        return tmin <= tmax;
      };
      if (slab(ox, ndx, minX, maxX) && slab(oy, ndy, minY, maxY) && slab(oz, ndz, minZ, maxZ)) {
        if (tmin >= 0 && tmin < bestT) {
          bestT = tmin;
          best = { id: m.id, kind: m.kind, distance: tmin, x: m.x, y: m.y + m.height * 0.5, z: m.z };
        }
      }
    }
    return best;
  }

  private isHostile(kind: MobKind): boolean {
    return kind === 'zombie' || kind === 'creeper' || kind === 'skeleton';
  }

  private dropsFor(m: MobEntity): MobDeathDrop[] {
    if (m.kind === 'cow') {
      const list: MobDeathDrop[] = [{ itemId: ItemId.RAW_BEEF, count: 1 + (Math.random() < 0.7 ? 1 : 0), x: m.x, y: m.y + 0.5, z: m.z, kind: m.kind }];
      if (Math.random() < 0.85) list.push({ itemId: ItemId.LEATHER, count: 1 + (Math.random() < 0.4 ? 1 : 0), x: m.x + 0.15, y: m.y + 0.5, z: m.z, kind: m.kind });
      return list;
    }
    if (m.kind === 'pig') return [{ itemId: ItemId.RAW_PORKCHOP, count: 1 + (Math.random() < 0.65 ? 1 : 0), x: m.x, y: m.y + 0.4, z: m.z, kind: m.kind }];
    if (m.kind === 'sheep') return [
      { itemId: ItemId.RAW_MUTTON, count: 1 + (Math.random() < 0.55 ? 1 : 0), x: m.x, y: m.y + 0.4, z: m.z, kind: m.kind },
      { itemId: BlockId.WOOL_WHITE, count: 1, x: m.x + 0.15, y: m.y + 0.4, z: m.z, kind: m.kind },
    ];
    if (m.kind === 'chicken') return [{ itemId: ItemId.RAW_CHICKEN, count: 1, x: m.x, y: m.y + 0.35, z: m.z, kind: m.kind }];
    if (m.kind === 'zombie') return [{ itemId: ItemId.ROTTEN_FLESH, count: 1 + (Math.random() < 0.5 ? 1 : 0), x: m.x, y: m.y + 0.6, z: m.z, kind: m.kind }];
    if (m.kind === 'creeper') return [{ itemId: ItemId.GUNPOWDER, count: 1 + (Math.random() < 0.6 ? 1 : 0), x: m.x, y: m.y + 0.6, z: m.z, kind: m.kind }];
    if (m.kind === 'skeleton') return [
      { itemId: ItemId.BONE, count: 1 + (Math.random() < 0.6 ? 1 : 0), x: m.x, y: m.y + 0.6, z: m.z, kind: m.kind },
      { itemId: ItemId.ARROW, count: 1 + (Math.random() < 0.5 ? 2 : 0), x: m.x + 0.15, y: m.y + 0.6, z: m.z, kind: m.kind },
    ];
    return [];
  }

  damageMob(id: number, amount: number, fromX: number, fromZ: number): MobDeathDrop[] {
    const m = this.mobs.find((mob) => mob.id === id);
    if (!m || m.deadTimer > 0) return [];
    m.hp -= amount;
    m.hurtTimer = 0.25;
    this.setHurtTint(m, 'hurt');

    const dx = m.x - fromX, dz = m.z - fromZ;
    const dist = Math.hypot(dx, dz) || 1;
    m.vx += (dx / dist) * 5.2;
    m.vz += (dz / dist) * 5.2;
    if (m.onGround) m.vy = 4.6;
    if (!this.isHostile(m.kind)) {
      m.walking = true; m.targetYaw = Math.atan2(dx, dz); m.stateTimer = 2.6;
    }

    if (m.hp <= 0) {
      m.deadTimer = 0.36;
      return this.dropsFor(m);
    }
    return [];
  }

  hitMobAtPoint(x: number, y: number, z: number, dmg: number, fromX: number, fromZ: number): MobDeathDrop[] | null {
    for (const m of this.mobs) {
      if (m.deadTimer > 0) continue;
      if (Math.hypot(x - m.x, z - m.z) <= m.halfW + 0.32 && y >= m.y - 0.1 && y <= m.y + m.height + 0.25) {
        return this.damageMob(m.id, dmg, fromX, fromZ);
      }
    }
    return null;
  }

  damageMobsInRadius(cx: number, cy: number, cz: number, radius: number, maxDmg: number): MobDeathDrop[] {
    const drops: MobDeathDrop[] = [];
    for (const m of this.mobs) {
      if (m.deadTimer > 0) continue;
      const d = Math.hypot(m.x - cx, (m.y + m.height * 0.5) - cy, m.z - cz);
      if (d < radius) {
        const dmg = Math.max(2, Math.round(maxDmg * (1 - d / radius)));
        drops.push(...this.damageMob(m.id, dmg, cx, cz));
      }
    }
    return drops;
  }

  getMobMarkers(): Array<{ x: number; z: number; hostile: boolean }> {
    const out: Array<{ x: number; z: number; hostile: boolean }> = [];
    for (const m of this.mobs) {
      if (m.deadTimer > 0) continue;
      out.push({ x: m.x, z: m.z, hostile: this.isHostile(m.kind) });
    }
    return out;
  }

  update(
    dt: number,
    sunDir: THREE.Vector3, sunColor: THREE.Color, ambientColor: THREE.Color, skyLevel: number, daylight: number,
    survivalActive: boolean, playerX: number, playerY: number, playerZ: number,
    getBlock: (x: number, y: number, z: number) => number,
    onPlayerHit: (damage: number, source: string, knockX: number, knockZ: number) => void,
    extra?: {
      onCreeperFuse?: (x: number, y: number, z: number) => void;
      onCreeperExplode?: (x: number, y: number, z: number) => void;
      onSkeletonShoot?: (x: number, y: number, z: number, vx: number, vy: number, vz: number) => void;
    },
  ): void {
    this.sunLight.position.copy(sunDir).multiplyScalar(30);
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = 1.45 * skyLevel;
    this.ambLight.color.copy(ambientColor);
    this.ambLight.intensity = 0.55 + 0.55 * skyLevel;

    this.spawnTick += dt;
    if (survivalActive && this.spawnTick >= 5.0) {
      this.spawnTick = 0;
      const hostiles = this.mobs.filter((m) => this.isHostile(m.kind)).length;
      const animals = this.mobs.length - hostiles;
      if (daylight < 0.42 && hostiles < 5) {
        const ang = Math.random() * Math.PI * 2;
        const r = 11 + Math.random() * 10;
        const wx = Math.floor(playerX + Math.cos(ang) * r);
        const wz = Math.floor(playerZ + Math.sin(ang) * r);
        const gy = this.findSurface(wx, wz, getBlock);
        if (gy > 0) {
          const pick: MobKind = Math.random() < 0.45 ? 'zombie' : Math.random() < 0.55 ? 'skeleton' : 'creeper';
          this.spawnOne(pick, wx, gy + 1, wz);
        }
      } else if (daylight > 0.65 && animals < 9) {
        const ang = Math.random() * Math.PI * 2;
        const r = 14 + Math.random() * 10;
        const wx = Math.floor(playerX + Math.cos(ang) * r);
        const wz = Math.floor(playerZ + Math.sin(ang) * r);
        const gy = this.findSurface(wx, wz, getBlock);
        if (gy > 0) {
          const kinds: MobKind[] = ['cow', 'sheep', 'pig', 'chicken'];
          this.spawnOne(kinds[Math.floor(Math.random() * 4)], wx, gy + 1, wz);
        }
      }
    }

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      if (m.deadTimer > 0) {
        m.deadTimer -= dt;
        m.group.rotation.z = Math.min(Math.PI / 2, (0.36 - m.deadTimer) * 5.0);
        if (m.deadTimer <= 0) {
          this.root.remove(m.group);
          this.mobs.splice(i, 1);
        }
        continue;
      }
      if (m.hurtTimer > 0) {
        m.hurtTimer -= dt;
        if (m.hurtTimer <= 0) { m.hurtTimer = 0; this.setHurtTint(m, 'normal'); }
      }
      if ((m.kind === 'zombie' || m.kind === 'skeleton') && daylight > 0.72 && Math.random() < dt * 0.4) {
        m.hp -= 4; m.hurtTimer = 0.2; this.setHurtTint(m, 'hurt');
        if (m.hp <= 0) { m.deadTimer = 0.35; continue; }
      }
      m.attackCooldown = Math.max(0, m.attackCooldown - dt);

      const dxP = playerX - m.x, dzP = playerZ - m.z;
      const distP = Math.hypot(dxP, dzP);
      if (m.kind === 'zombie' && survivalActive && distP < 24) {
        m.walking = distP > 1.25; m.targetYaw = Math.atan2(dxP, dzP);
        if (distP < 1.5 && Math.abs(playerY - m.y) < 1.8 && m.attackCooldown <= 0) {
          m.attackCooldown = 1.1;
          const inv = distP || 1;
          onPlayerHit(3, 'slain by zombie', (dxP / inv) * 4.5, (dzP / inv) * 4.5);
        }
      } else if (m.kind === 'creeper' && survivalActive && distP < 22) {
        m.targetYaw = Math.atan2(dxP, dzP);
        if (distP < 3.1 && Math.abs(playerY - m.y) < 2.2) {
          m.walking = false;
          if (!m.hissed) {
            m.hissed = true;
            extra?.onCreeperFuse?.(m.x, m.y + 1, m.z);
          }
          m.fuseTimer += dt;
          const flash = Math.floor(m.fuseTimer * 9) % 2 === 0;
          if (m.hurtTimer <= 0) this.setHurtTint(m, flash ? 'flash' : 'normal');
          const swell = 1 + Math.min(0.32, m.fuseTimer * 0.22);
          m.group.scale.set(swell, 1 + (swell - 1) * 0.45, swell);
          if (m.fuseTimer >= 1.5) {
            const ex = m.x, ey = m.y + 0.8, ez = m.z;
            this.root.remove(m.group);
            this.mobs.splice(i, 1);
            extra?.onCreeperExplode?.(ex, ey, ez);
            continue;
          }
        } else {
          m.walking = distP > 2.4;
          if (m.fuseTimer > 0) {
            m.fuseTimer = Math.max(0, m.fuseTimer - dt * 1.4);
            m.group.scale.setScalar(1);
            if (m.hurtTimer <= 0) this.setHurtTint(m, 'normal');
            if (m.fuseTimer === 0) m.hissed = false;
          }
        }
      } else if (m.kind === 'skeleton' && survivalActive && distP < 26) {
        m.targetYaw = Math.atan2(dxP, dzP);
        m.walking = distP > 9.5;
        if (distP < 16 && distP > 2.0 && Math.abs(playerY - m.y) < 6 && m.attackCooldown <= 0) {
          m.attackCooldown = 2.4;
          const speed = 17;
          const t = distP / speed;
          const dyAim = (playerY + 1.1) - (m.y + 1.35) + 0.5 * 14.5 * t * t;
          const inv = Math.max(0.1, distP);
          extra?.onSkeletonShoot?.(
            m.x, m.y + 1.38, m.z,
            (dxP / inv) * speed, dyAim / Math.max(0.15, t), (dzP / inv) * speed,
          );
        }
      } else {
        m.stateTimer -= dt;
        if (m.stateTimer <= 0) {
          m.walking = !m.walking;
          m.stateTimer = m.walking ? 2.2 + Math.random() * 3.5 : 1.5 + Math.random() * 3.2;
          if (m.walking) {
            const distHome = Math.hypot(m.x - m.homeX, m.z - m.homeZ);
            m.targetYaw = distHome > 20
              ? Math.atan2(m.homeX - m.x, m.homeZ - m.z) + (Math.random() - 0.5) * 0.5
              : Math.random() * Math.PI * 2;
          }
        }
      }

      for (let j = 0; j < this.mobs.length; j++) {
        if (i === j || this.mobs[j].deadTimer > 0) continue;
        const o = this.mobs[j];
        const sx = m.x - o.x, sz = m.z - o.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.01 && sd < m.halfW + o.halfW + 0.15) {
          m.vx += (sx / sd) * 2.8 * dt; m.vz += (sz / sd) * 2.8 * dt;
        }
      }

      let diff = m.targetYaw - m.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      m.yaw += diff * Math.min(1, dt * 5.0);

      const moveSpeed = m.walking ? (m.hurtTimer > 0 && !this.isHostile(m.kind) ? m.speed * 1.65 : m.speed) : 0;
      m.vx += (Math.sin(m.yaw) * moveSpeed - m.vx) * Math.min(1, dt * 8);
      m.vz += (Math.cos(m.yaw) * moveSpeed - m.vz) * Math.min(1, dt * 8);

      const nextX = m.x + m.vx * dt, nextZ = m.z + m.vz * dt;
      const footY = Math.floor(m.y + 0.08);
      const bx = Math.floor(nextX), bz = Math.floor(nextZ);
      const blockAhead = isBlockSolid(getBlock(bx, footY, bz));
      const headroom = !isBlockSolid(getBlock(bx, footY + 1, bz)) && !isBlockSolid(getBlock(bx, footY + 2, bz));
      const waterAhead = getBlock(bx, footY - 1, bz) === BlockId.WATER || getBlock(bx, footY, bz) === BlockId.WATER || getBlock(bx, footY, bz) === BlockId.LAVA;

      if (!waterAhead) {
        if (!blockAhead) { m.x = nextX; m.z = nextZ; m.jumpWait = false; }
        else if (headroom && m.onGround) { m.vy = 6.9; m.onGround = false; m.jumpWait = true; }
        else if (m.jumpWait && m.y >= footY + 0.85) { m.x = nextX; m.z = nextZ; }
        else if (!headroom) { m.targetYaw += Math.PI * 0.75; m.vx *= -0.3; m.vz *= -0.3; }
      } else m.targetYaw += Math.PI * 0.85;

      m.vy -= 18 * dt;
      const nextY = m.y + m.vy * dt;
      const underSolid = isBlockSolid(getBlock(Math.floor(m.x), Math.floor(nextY), Math.floor(m.z)));
      if (m.vy <= 0 && underSolid) {
        const targetY = Math.floor(nextY) + 1;
        if (targetY - m.y <= 0.35) { m.y = targetY; m.vy = 0; m.onGround = true; m.jumpWait = false; }
        else m.vy = 0;
      } else { m.y = nextY; m.onGround = false; }

      const smooth = Math.min(1, dt * 16);
      m.renderX += (m.x - m.renderX) * smooth;
      m.renderY += (m.y - m.renderY) * Math.min(1, dt * 14);
      m.renderZ += (m.z - m.renderZ) * smooth;

      if (m.walking) {
        m.walkPhase += dt * moveSpeed * 7.2;
        const swing = Math.sin(m.walkPhase) * 0.48;
        for (let k = 0; k < m.legs.length; k++) m.legs[k].rotation.x = k % 2 === 0 ? swing : -swing;
        m.head.rotation.x = Math.sin(m.walkPhase * 0.5) * 0.08;
      } else {
        for (const leg of m.legs) leg.rotation.x *= Math.max(0, 1 - dt * 10);
        m.head.rotation.x = Math.sin(m.stateTimer * 1.4) * 0.1;
      }
      m.group.position.set(m.renderX, m.renderY, m.renderZ);
      m.group.rotation.y = m.yaw;
      m.group.rotation.z = 0;
      // Keep contact shadow anchored lightly above ground below
      m.shadow.visible = m.onGround;
    }
  }

  dispose(): void {
    this.clear();
    for (const g of this.geoCache.values()) g.dispose();
    for (const m of this.matCache.values()) m.dispose();
    this.hurtMat.dispose();
    this.flashMat.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
    this.geoCache.clear();
    this.matCache.clear();
  }
}
