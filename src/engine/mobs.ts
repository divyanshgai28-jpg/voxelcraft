import * as THREE from 'three';
import { BlockId, isBlockSolid } from '../blocks/blockRegistry';
import { ItemId } from '../blocks/items';

export type MobKind = 'sheep' | 'pig' | 'chicken' | 'zombie';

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

interface MobEntity {
  id: number;
  kind: MobKind;
  group: THREE.Group;
  legs: THREE.Mesh[];
  head: THREE.Group;
  materials: THREE.MeshLambertMaterial[];
  baseColors: number[];
  x: number;
  y: number;
  z: number;
  renderX: number;
  renderY: number;
  renderZ: number;
  vy: number;
  vx: number;
  vz: number;
  yaw: number;
  targetYaw: number;
  speed: number;
  walkPhase: number;
  stateTimer: number;
  walking: boolean;
  homeX: number;
  homeZ: number;
  hp: number;
  maxHp: number;
  halfW: number;
  height: number;
  hurtTimer: number;
  deadTimer: number; // >0 while playing death fall animation
  attackCooldown: number;
  onGround: boolean;
  jumpWait: boolean;
}

/**
 * Living world mobs:
 * - Passive wildlife: Sheep, Pigs, Chickens (killable for Raw Mutton/Porkchop/Chicken + Wool!)
 * - Hostile night threat: Zombies (chase player at night/dusk in Survival, deal melee damage!)
 * - Smooth parabolic jumping + interpolated renderY so animals never teleport up/down blocks
 * - Gentle mob-to-mob separation so animals never overlap
 */
export class MobSystem {
  private mobs: MobEntity[] = [];
  private nextId = 1;
  private root = new THREE.Group();
  private sunLight: THREE.DirectionalLight;
  private ambLight: THREE.HemisphereLight;
  private spawnTick = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.35);
    this.ambLight = new THREE.HemisphereLight(0xaad0f5, 0x4b5f3d, 0.85);
    this.root.add(this.sunLight);
    this.root.add(this.ambLight);
    this.scene.add(this.root);
  }

  private trackMat(mats: THREE.MeshLambertMaterial[], cols: number[], hex: number): THREE.MeshLambertMaterial {
    const m = new THREE.MeshLambertMaterial({ color: hex });
    mats.push(m);
    cols.push(hex);
    return m;
  }

  private buildMesh(kind: MobKind): {
    group: THREE.Group; legs: THREE.Mesh[]; head: THREE.Group;
    materials: THREE.MeshLambertMaterial[]; baseColors: number[];
    halfW: number; height: number; maxHp: number; speed: number;
  } {
    const group = new THREE.Group();
    const materials: THREE.MeshLambertMaterial[] = [];
    const baseColors: number[] = [];
    const legs: THREE.Mesh[] = [];
    const head = new THREE.Group();

    if (kind === 'sheep') {
      const wool = this.trackMat(materials, baseColors, 0xf2f0e8);
      const skin = this.trackMat(materials, baseColors, 0xd8c3b0);
      const dark = this.trackMat(materials, baseColors, 0x262626);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.62, 1.05), wool);
      body.position.set(0, 0.72, 0);
      group.add(body);
      head.position.set(0, 0.9, 0.56);
      head.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.48), skin));
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.34), wool);
      cap.position.set(0, 0.18, -0.05);
      head.add(cap);
      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), dark);
      eyeL.position.set(-0.12, 0.04, 0.24);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.12;
      head.add(eyeL, eyeR);
      group.add(head);
      const legGeo = new THREE.BoxGeometry(0.18, 0.44, 0.18);
      for (const [lx, lz] of [[-0.2, 0.32], [0.2, 0.32], [-0.2, -0.32], [0.2, -0.32]]) {
        const leg = new THREE.Mesh(legGeo, skin);
        leg.position.set(lx, 0.22, lz);
        group.add(leg); legs.push(leg);
      }
      return { group, legs, head, materials, baseColors, halfW: 0.42, height: 1.25, maxHp: 8, speed: 1.15 };
    }

    if (kind === 'pig') {
      const pink = this.trackMat(materials, baseColors, 0xf0a6b0);
      const snoutMat = this.trackMat(materials, baseColors, 0xdc8591);
      const dark = this.trackMat(materials, baseColors, 0x232323);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.54, 0.96), pink);
      body.position.set(0, 0.56, 0);
      group.add(body);
      head.position.set(0, 0.72, 0.54);
      head.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.44), pink));
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.1), snoutMat);
      snout.position.set(0, -0.06, 0.24);
      head.add(snout);
      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.04), dark);
      eyeL.position.set(-0.14, 0.06, 0.22);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.14;
      head.add(eyeL, eyeR);
      group.add(head);
      const legGeo = new THREE.BoxGeometry(0.18, 0.34, 0.18);
      for (const [lx, lz] of [[-0.2, 0.3], [0.2, 0.3], [-0.2, -0.3], [0.2, -0.3]]) {
        const leg = new THREE.Mesh(legGeo, pink);
        leg.position.set(lx, 0.17, lz);
        group.add(leg); legs.push(leg);
      }
      return { group, legs, head, materials, baseColors, halfW: 0.42, height: 1.0, maxHp: 10, speed: 1.3 };
    }

    if (kind === 'zombie') {
      const green = this.trackMat(materials, baseColors, 0x4f7c42);
      const shirt = this.trackMat(materials, baseColors, 0x35697a);
      const pants = this.trackMat(materials, baseColors, 0x3a3763);
      const eyeMat = this.trackMat(materials, baseColors, 0x161c14);
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.3), shirt);
      torso.position.set(0, 1.08, 0);
      group.add(torso);
      head.position.set(0, 1.68, 0);
      head.add(new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), green));
      const eL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), eyeMat);
      eL.position.set(-0.11, 0.02, 0.24);
      const eR = eL.clone(); eR.position.x = 0.11;
      head.add(eL, eR);
      group.add(head);
      // Outstretched zombie arms
      for (const ax of [-0.38, 0.38]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.62), green);
        arm.position.set(ax, 1.28, 0.28);
        group.add(arm);
      }
      const legGeo = new THREE.BoxGeometry(0.24, 0.72, 0.24);
      for (const lx of [-0.14, 0.14]) {
        const leg = new THREE.Mesh(legGeo, pants);
        leg.position.set(lx, 0.36, 0);
        group.add(leg); legs.push(leg);
      }
      return { group, legs, head, materials, baseColors, halfW: 0.36, height: 1.92, maxHp: 16, speed: 1.85 };
    }

    // Chicken
    const white = this.trackMat(materials, baseColors, 0xf5f5f2);
    const beakMat = this.trackMat(materials, baseColors, 0xf2b538);
    const wattleMat = this.trackMat(materials, baseColors, 0xd93832);
    const dark = this.trackMat(materials, baseColors, 0x1f1f1f);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.46), white);
    body.position.set(0, 0.38, 0);
    group.add(body);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.34), this.trackMat(materials, baseColors, 0xe4e4dc));
    wingL.position.set(-0.22, 0.4, 0);
    const wingR = wingL.clone(); wingR.position.x = 0.22;
    group.add(wingL, wingR);
    head.position.set(0, 0.62, 0.18);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), white));
    const beak = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.12), beakMat);
    beak.position.set(0, -0.02, 0.16);
    const wattle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.06), wattleMat);
    wattle.position.set(0, -0.1, 0.14);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.03), dark);
    eyeL.position.set(-0.08, 0.05, 0.12);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.08;
    head.add(beak, wattle, eyeL, eyeR);
    group.add(head);
    const legGeo = new THREE.BoxGeometry(0.06, 0.24, 0.06);
    for (const lx of [-0.08, 0.08]) {
      const leg = new THREE.Mesh(legGeo, beakMat);
      leg.position.set(lx, 0.12, 0);
      group.add(leg); legs.push(leg);
    }
    return { group, legs, head, materials, baseColors, halfW: 0.28, height: 0.78, maxHp: 4, speed: 1.5 };
  }

  clear(): void {
    for (const m of this.mobs) this.root.remove(m.group);
    this.mobs = [];
  }

  private spawnOne(kind: MobKind, wx: number, wy: number, wz: number): void {
    const built = this.buildMesh(kind);
    const yaw = Math.random() * Math.PI * 2;
    built.group.position.set(wx + 0.5, wy, wz + 0.5);
    built.group.rotation.y = yaw;
    this.root.add(built.group);
    this.mobs.push({
      id: this.nextId++,
      kind,
      group: built.group,
      legs: built.legs,
      head: built.head,
      materials: built.materials,
      baseColors: built.baseColors,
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
      onGround: true, jumpWait: false,
    });
  }

  spawnAround(cx: number, cz: number, getBlock: (x: number, y: number, z: number) => number, count = 12): void {
    this.clear();
    const kinds: MobKind[] = ['sheep', 'pig', 'chicken', 'sheep', 'pig', 'chicken'];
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

  /** Ray-vs-AABB hit test for attacking animals and zombies cleanly */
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
        let t1 = (mn - o) / d;
        let t2 = (mx - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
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

  /** Apply melee hit damage, knockback, hop, and red hurt flash */
  damageMob(id: number, amount: number, fromX: number, fromZ: number): MobDeathDrop[] {
    const m = this.mobs.find((mob) => mob.id === id);
    if (!m || m.deadTimer > 0) return [];
    m.hp -= amount;
    m.hurtTimer = 0.25;
    // Knockback away from player + panic run for passive mobs
    const dx = m.x - fromX;
    const dz = m.z - fromZ;
    const dist = Math.hypot(dx, dz) || 1;
    m.vx += (dx / dist) * 5.2;
    m.vz += (dz / dist) * 5.2;
    if (m.onGround) m.vy = 4.6;
    if (m.kind !== 'zombie') {
      m.walking = true;
      m.targetYaw = Math.atan2(dx, dz);
      m.stateTimer = 2.6;
    }

    if (m.hp <= 0) {
      m.deadTimer = 0.38;
      const drops: MobDeathDrop[] = [];
      if (m.kind === 'pig') {
        drops.push({ itemId: ItemId.RAW_PORKCHOP, count: 1 + (Math.random() < 0.65 ? 1 : 0), x: m.x, y: m.y + 0.4, z: m.z, kind: m.kind });
      } else if (m.kind === 'sheep') {
        drops.push({ itemId: ItemId.RAW_MUTTON, count: 1 + (Math.random() < 0.55 ? 1 : 0), x: m.x, y: m.y + 0.4, z: m.z, kind: m.kind });
        drops.push({ itemId: BlockId.WOOL_WHITE, count: 1, x: m.x + 0.15, y: m.y + 0.4, z: m.z, kind: m.kind });
      } else if (m.kind === 'chicken') {
        drops.push({ itemId: ItemId.RAW_CHICKEN, count: 1, x: m.x, y: m.y + 0.35, z: m.z, kind: m.kind });
      } else if (m.kind === 'zombie') {
        drops.push({ itemId: ItemId.ROTTEN_FLESH, count: 1 + (Math.random() < 0.5 ? 1 : 0), x: m.x, y: m.y + 0.6, z: m.z, kind: m.kind });
      }
      return drops;
    }
    return [];
  }

  update(
    dt: number,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    ambientColor: THREE.Color,
    skyLevel: number,
    daylight: number,
    survivalActive: boolean,
    playerX: number,
    playerY: number,
    playerZ: number,
    getBlock: (x: number, y: number, z: number) => number,
    onPlayerHit: (damage: number, source: string, knockX: number, knockZ: number) => void,
  ): void {
    this.sunLight.position.copy(sunDir).multiplyScalar(30);
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = 1.45 * skyLevel;
    this.ambLight.color.copy(ambientColor);
    this.ambLight.intensity = 0.55 + 0.55 * skyLevel;

    // Periodic zombie spawns at night & animal replenishment
    this.spawnTick += dt;
    if (survivalActive && this.spawnTick >= 4.5) {
      this.spawnTick = 0;
      const zombies = this.mobs.filter((m) => m.kind === 'zombie').length;
      const animals = this.mobs.length - zombies;
      if (daylight < 0.4 && zombies < 4) {
        const ang = Math.random() * Math.PI * 2;
        const r = 11 + Math.random() * 8;
        const wx = Math.floor(playerX + Math.cos(ang) * r);
        const wz = Math.floor(playerZ + Math.sin(ang) * r);
        const gy = this.findSurface(wx, wz, getBlock);
        if (gy > 0) this.spawnOne('zombie', wx, gy + 1, wz);
      } else if (daylight > 0.65 && animals < 9) {
        const ang = Math.random() * Math.PI * 2;
        const r = 14 + Math.random() * 10;
        const wx = Math.floor(playerX + Math.cos(ang) * r);
        const wz = Math.floor(playerZ + Math.sin(ang) * r);
        const gy = this.findSurface(wx, wz, getBlock);
        if (gy > 0) {
          const kinds: MobKind[] = ['sheep', 'pig', 'chicken'];
          this.spawnOne(kinds[Math.floor(Math.random() * 3)], wx, gy + 1, wz);
        }
      }
    }

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];

      // Death tilt & vanish animation
      if (m.deadTimer > 0) {
        m.deadTimer -= dt;
        m.group.rotation.z = Math.min(Math.PI / 2, (0.38 - m.deadTimer) * 4.8);
        for (const mat of m.materials) mat.color.setHex(0xee5555);
        if (m.deadTimer <= 0) {
          this.root.remove(m.group);
          this.mobs.splice(i, 1);
        }
        continue;
      }

      // Red hurt flash reset
      if (m.hurtTimer > 0) {
        m.hurtTimer = Math.max(0, m.hurtTimer - dt);
        for (let k = 0; k < m.materials.length; k++) {
          m.materials[k].color.setHex(m.hurtTimer > 0 ? 0xff4c4c : m.baseColors[k]);
        }
      }

      // Despawn zombies gently in bright morning sunlight
      if (m.kind === 'zombie' && daylight > 0.72 && Math.random() < dt * 0.4) {
        m.hp -= 4;
        m.hurtTimer = 0.2;
        if (m.hp <= 0) { m.deadTimer = 0.35; continue; }
      }

      m.attackCooldown = Math.max(0, m.attackCooldown - dt);

      // AI steering
      const dxP = playerX - m.x;
      const dzP = playerZ - m.z;
      const distP = Math.hypot(dxP, dzP);

      if (m.kind === 'zombie' && survivalActive && distP < 24) {
        m.walking = distP > 1.25;
        m.targetYaw = Math.atan2(dxP, dzP);
        if (distP < 1.5 && Math.abs(playerY - m.y) < 1.8 && m.attackCooldown <= 0) {
          m.attackCooldown = 1.1;
          const inv = distP || 1;
          onPlayerHit(3, 'zombie', (dxP / inv) * 4.5, (dzP / inv) * 4.5);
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

      // Gentle mob-to-mob separation so animals never stack inside each other
      for (let j = 0; j < this.mobs.length; j++) {
        if (i === j || this.mobs[j].deadTimer > 0) continue;
        const o = this.mobs[j];
        const sx = m.x - o.x;
        const sz = m.z - o.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.01 && sd < m.halfW + o.halfW + 0.15) {
          m.vx += (sx / sd) * 2.8 * dt;
          m.vz += (sz / sd) * 2.8 * dt;
        }
      }

      // Smooth turn
      let diff = m.targetYaw - m.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      m.yaw += diff * Math.min(1, dt * 5.0);

      // Desired walk velocity + smooth knockback decay
      const moveSpeed = m.walking ? (m.hurtTimer > 0 && m.kind !== 'zombie' ? m.speed * 1.65 : m.speed) : 0;
      const desiredVx = Math.sin(m.yaw) * moveSpeed;
      const desiredVz = Math.cos(m.yaw) * moveSpeed;
      m.vx += (desiredVx - m.vx) * Math.min(1, dt * 8);
      m.vz += (desiredVz - m.vz) * Math.min(1, dt * 8);

      // Smooth vertical physics & obstacle check (NO snapping/clipping up blocks!)
      const nextX = m.x + m.vx * dt;
      const nextZ = m.z + m.vz * dt;
      const footY = Math.floor(m.y + 0.08);
      const bx = Math.floor(nextX);
      const bz = Math.floor(nextZ);
      const blockAhead = isBlockSolid(getBlock(bx, footY, bz));
      const headroom = !isBlockSolid(getBlock(bx, footY + 1, bz)) && !isBlockSolid(getBlock(bx, footY + 2, bz));
      const waterAhead = getBlock(bx, footY - 1, bz) === BlockId.WATER || getBlock(bx, footY, bz) === BlockId.WATER;

      if (!waterAhead) {
        if (!blockAhead) {
          // Allow horizontal crossing smoothly
          m.x = nextX;
          m.z = nextZ;
          m.jumpWait = false;
        } else if (headroom && m.onGround) {
          // Start clean parabolic jump arc FIRST — only cross onto block once feet clear top!
          m.vy = 6.9;
          m.onGround = false;
          m.jumpWait = true;
        } else if (m.jumpWait && m.y >= footY + 0.85) {
          m.x = nextX;
          m.z = nextZ;
        } else if (!headroom) {
          m.targetYaw += Math.PI * 0.75;
          m.vx *= -0.3;
          m.vz *= -0.3;
        }
      } else {
        m.targetYaw += Math.PI * 0.85;
      }

      // Gravity & smooth ground settle
      m.vy -= 18 * dt;
      const nextY = m.y + m.vy * dt;
      const underSolid = isBlockSolid(getBlock(Math.floor(m.x), Math.floor(nextY), Math.floor(m.z)));
      if (m.vy <= 0 && underSolid) {
        const targetY = Math.floor(nextY) + 1;
        // Never teleport upward more than 0.25m in one step!
        if (targetY - m.y <= 0.35) {
          m.y = targetY;
          m.vy = 0;
          m.onGround = true;
          m.jumpWait = false;
        } else {
          m.vy = 0;
        }
      } else {
        m.y = nextY;
        m.onGround = false;
      }

      // Interpolate visual position so movement up & down blocks is silky smooth!
      const smooth = Math.min(1, dt * 16);
      m.renderX += (m.x - m.renderX) * smooth;
      m.renderY += (m.y - m.renderY) * Math.min(1, dt * 14);
      m.renderZ += (m.z - m.renderZ) * smooth;

      if (m.walking) {
        m.walkPhase += dt * moveSpeed * 7.2;
        const swing = Math.sin(m.walkPhase) * 0.48;
        for (let k = 0; k < m.legs.length; k++) {
          m.legs[k].rotation.x = k % 2 === 0 ? swing : -swing;
        }
        m.head.rotation.x = Math.sin(m.walkPhase * 0.5) * 0.08;
      } else {
        for (const leg of m.legs) leg.rotation.x *= Math.max(0, 1 - dt * 10);
        m.head.rotation.x = Math.sin(m.stateTimer * 1.4) * 0.1;
      }

      m.group.position.set(m.renderX, m.renderY, m.renderZ);
      m.group.rotation.y = m.yaw;
      m.group.rotation.z = 0;
    }
  }
}
