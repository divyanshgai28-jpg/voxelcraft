import * as THREE from 'three';
import { BlockId, isBlockSolid } from '../blocks/blockRegistry';

export interface ArrowEntity {
  id: number;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fromPlayer: boolean;
  damage: number;
  age: number;
  stuck: boolean;
}

export interface PrimedTntEntity {
  id: number;
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number; // seconds remaining (2.8s default)
}

export interface XpOrbEntity {
  id: number;
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  amount: number;
  age: number;
}

/**
 * Memory-lean pooled entity system for:
 * - Arcing 3D Arrows (player Bow & hostile Skeletons)
 * - Ignited Primed TNT blocks with swelling/flashing fuse & craters
 * - Glowing bobbing XP Orbs that magnetize toward the player
 */
export class DynamicEntitySystem {
  arrows: ArrowEntity[] = [];
  tnts: PrimedTntEntity[] = [];
  xpOrbs: XpOrbEntity[] = [];
  private nextId = 1;

  // Shared GPU resources (zero per-entity allocations/leaks!)
  private readonly shaftGeo = new THREE.BoxGeometry(0.045, 0.045, 0.56);
  private readonly tipGeo = new THREE.BoxGeometry(0.07, 0.07, 0.11);
  private readonly fletchGeo = new THREE.BoxGeometry(0.11, 0.02, 0.14);
  private readonly shaftMat = new THREE.MeshBasicMaterial({ color: 0x9c6c39 });
  private readonly tipMat = new THREE.MeshBasicMaterial({ color: 0xd0d0d8 });
  private readonly fletchMat = new THREE.MeshBasicMaterial({ color: 0xf4f0e4 });

  private readonly tntGeo = new THREE.BoxGeometry(0.98, 0.98, 0.98);
  private readonly tntRedMat = new THREE.MeshBasicMaterial({ color: 0xdb352c });
  private readonly tntFlashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  private readonly xpGeo = new THREE.OctahedronGeometry(0.13, 0);
  private readonly xpMat = new THREE.MeshBasicMaterial({ color: 0x95ff38, transparent: true, opacity: 0.92 });

  constructor(private readonly scene: THREE.Scene) {}

  spawnArrow(x: number, y: number, z: number, vx: number, vy: number, vz: number, fromPlayer: boolean, damage = 6): void {
    if (this.arrows.length > 36) {
      const oldest = this.arrows.shift()!;
      this.scene.remove(oldest.mesh);
    }
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(this.shaftGeo, this.shaftMat);
    const tip = new THREE.Mesh(this.tipGeo, this.tipMat);
    tip.position.z = 0.28;
    const fletch = new THREE.Mesh(this.fletchGeo, this.fletchMat);
    fletch.position.z = -0.22;
    g.add(shaft, tip, fletch);
    g.position.set(x, y, z);
    g.lookAt(x + vx, y + vy, z + vz);
    this.scene.add(g);
    this.arrows.push({ id: this.nextId++, mesh: g, x, y, z, vx, vy, vz, fromPlayer, damage, age: 0, stuck: false });
  }

  spawnPrimedTnt(x: number, y: number, z: number, fuse = 2.8): void {
    if (this.tnts.length > 12) return;
    const m = new THREE.Mesh(this.tntGeo, this.tntRedMat);
    m.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.scene.add(m);
    this.tnts.push({
      id: this.nextId++, mesh: m,
      x: x + 0.5, y: y + 0.5, z: z + 0.5,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 3.4,
      vz: (Math.random() - 0.5) * 1.4,
      fuse,
    });
  }

  spawnXpOrb(x: number, y: number, z: number, amount: number): void {
    if (amount <= 0) return;
    if (this.xpOrbs.length > 48) {
      const oldest = this.xpOrbs.shift()!;
      this.scene.remove(oldest.mesh);
    }
    const m = new THREE.Mesh(this.xpGeo, this.xpMat);
    m.position.set(x, y, z);
    this.scene.add(m);
    this.xpOrbs.push({
      id: this.nextId++, mesh: m,
      x, y, z,
      vx: (Math.random() - 0.5) * 2.5,
      vy: 2.8 + Math.random() * 1.2,
      vz: (Math.random() - 0.5) * 2.5,
      amount,
      age: 0,
    });
  }

  update(
    dt: number,
    playerX: number, playerY: number, playerZ: number,
    getBlock: (x: number, y: number, z: number) => number,
    cb: {
      onArrowHitPlayer: (dmg: number, kx: number, kz: number) => void;
      onArrowHitMob: (x: number, y: number, z: number, dmg: number) => boolean;
      onArrowImpact: (x: number, y: number, z: number) => void;
      onTntExplode: (x: number, y: number, z: number) => void;
      onXpPickup: (amount: number) => void;
    },
  ): void {
    // 1. Arrows
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.age += dt;
      if (a.age > (a.stuck ? 12 : 6)) {
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
        continue;
      }
      if (a.stuck) continue;

      a.vy -= 14.5 * dt;
      const nx = a.x + a.vx * dt;
      const ny = a.y + a.vy * dt;
      const nz = a.z + a.vz * dt;

      if (a.fromPlayer) {
        if (cb.onArrowHitMob(nx, ny, nz, a.damage)) {
          cb.onArrowImpact(nx, ny, nz);
          this.scene.remove(a.mesh);
          this.arrows.splice(i, 1);
          continue;
        }
      } else {
        const dp = Math.hypot(nx - playerX, nz - playerZ);
        if (dp < 0.55 && ny >= playerY && ny <= playerY + 1.85) {
          const len = Math.max(0.1, Math.hypot(a.vx, a.vz));
          cb.onArrowHitPlayer(a.damage, (a.vx / len) * 3.5, (a.vz / len) * 3.5);
          cb.onArrowImpact(nx, ny, nz);
          this.scene.remove(a.mesh);
          this.arrows.splice(i, 1);
          continue;
        }
      }

      const hitBlock = getBlock(Math.floor(nx), Math.floor(ny), Math.floor(nz));
      if (isBlockSolid(hitBlock) && hitBlock !== BlockId.OAK_DOOR_OPEN) {
        a.stuck = true;
        cb.onArrowImpact(a.x, a.y, a.z);
        continue;
      }
      a.x = nx; a.y = ny; a.z = nz;
      a.mesh.position.set(a.x, a.y, a.z);
      a.mesh.lookAt(a.x + a.vx, a.y + a.vy, a.z + a.vz);
    }

    // 2. Primed TNT
    for (let i = this.tnts.length - 1; i >= 0; i--) {
      const t = this.tnts[i];
      t.fuse -= dt;
      t.vy -= 18 * dt;
      const ny = t.y + t.vy * dt;
      if (isBlockSolid(getBlock(Math.floor(t.x), Math.floor(ny - 0.5), Math.floor(t.z)))) {
        t.vy = 0; t.vx *= 0.72; t.vz *= 0.72;
      } else {
        t.y = ny;
      }
      const nx = t.x + t.vx * dt;
      const nz = t.z + t.vz * dt;
      if (!isBlockSolid(getBlock(Math.floor(nx), Math.floor(t.y), Math.floor(t.z)))) t.x = nx;
      if (!isBlockSolid(getBlock(Math.floor(t.x), Math.floor(t.y), Math.floor(nz)))) t.z = nz;

      const flash = Math.floor(t.fuse * 7) % 2 === 0;
      t.mesh.material = flash ? this.tntFlashMat : this.tntRedMat;
      const swell = t.fuse < 0.45 ? 1 + (0.45 - t.fuse) * 0.55 : 1.0;
      t.mesh.scale.setScalar(swell);
      t.mesh.position.set(t.x, t.y, t.z);

      if (t.fuse <= 0) {
        const ex = t.x, ey = t.y, ez = t.z;
        this.scene.remove(t.mesh);
        this.tnts.splice(i, 1);
        cb.onTntExplode(ex, ey, ez);
      }
    }

    // 3. Magnetizing XP orbs
    for (let i = this.xpOrbs.length - 1; i >= 0; i--) {
      const o = this.xpOrbs[i];
      o.age += dt;
      if (o.age > 90) {
        this.scene.remove(o.mesh);
        this.xpOrbs.splice(i, 1);
        continue;
      }
      const dx = playerX - o.x;
      const dy = (playerY + 0.9) - o.y;
      const dz = playerZ - o.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 4.5) {
        const pull = Math.min(1, dt * (6 + (4.5 - dist) * 2.5));
        o.x += dx * pull; o.y += dy * pull; o.z += dz * pull;
        if (dist < 0.95) {
          this.scene.remove(o.mesh);
          this.xpOrbs.splice(i, 1);
          cb.onXpPickup(o.amount);
          continue;
        }
      } else {
        o.vy -= 12 * dt;
        const ny = o.y + o.vy * dt;
        if (isBlockSolid(getBlock(Math.floor(o.x), Math.floor(ny - 0.14), Math.floor(o.z)))) {
          o.vy = 0; o.vx *= 0.72; o.vz *= 0.72;
        } else o.y = ny;
        o.x += o.vx * dt; o.z += o.vz * dt;
      }
      o.mesh.position.set(o.x, o.y + Math.sin(o.age * 5) * 0.06, o.z);
      o.mesh.rotation.y += dt * 3.5;
    }
  }

  clear(): void {
    for (const a of this.arrows) this.scene.remove(a.mesh);
    for (const t of this.tnts) this.scene.remove(t.mesh);
    for (const o of this.xpOrbs) this.scene.remove(o.mesh);
    this.arrows = [];
    this.tnts = [];
    this.xpOrbs = [];
  }

  dispose(): void {
    this.clear();
    this.shaftGeo.dispose(); this.tipGeo.dispose(); this.fletchGeo.dispose();
    this.shaftMat.dispose(); this.tipMat.dispose(); this.fletchMat.dispose();
    this.tntGeo.dispose(); this.tntRedMat.dispose(); this.tntFlashMat.dispose();
    this.xpGeo.dispose(); this.xpMat.dispose();
  }
}
