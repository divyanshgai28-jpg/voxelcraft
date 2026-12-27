import * as THREE from 'three';
import { BlockId, isBlockSolid } from '../blocks/blockRegistry';

type MobKind = 'sheep' | 'pig' | 'chicken';

interface MobEntity {
  kind: MobKind;
  group: THREE.Group;
  legs: THREE.Mesh[];
  head: THREE.Group;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  targetYaw: number;
  speed: number;
  walkPhase: number;
  stateTimer: number;
  walking: boolean;
  homeX: number;
  homeZ: number;
}

const mat = (hex: number) => new THREE.MeshLambertMaterial({ color: hex });

/** Living world roaming voxel animals: sheep, pigs, and chickens with leg swing & terrain following */
export class MobSystem {
  private mobs: MobEntity[] = [];
  private root = new THREE.Group();
  private sunLight: THREE.DirectionalLight;
  private ambLight: THREE.HemisphereLight;

  constructor(private readonly scene: THREE.Scene) {
    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.35);
    this.ambLight = new THREE.HemisphereLight(0xaad0f5, 0x4b5f3d, 0.85);
    this.root.add(this.sunLight);
    this.root.add(this.ambLight);
    this.scene.add(this.root);
  }

  private createSheepMesh(): { group: THREE.Group; legs: THREE.Mesh[]; head: THREE.Group } {
    const group = new THREE.Group();
    const woolMat = mat(0xf2f0e8);
    const skinMat = mat(0xd8c3b0);
    const darkMat = mat(0x282828);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.62, 1.05), woolMat);
    body.position.set(0, 0.72, 0);
    group.add(body);

    const head = new THREE.Group();
    head.position.set(0, 0.9, 0.56);
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.48), skinMat);
    head.add(headMesh);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.34), woolMat);
    cap.position.set(0, 0.18, -0.05);
    head.add(cap);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), darkMat);
    eyeL.position.set(-0.12, 0.04, 0.24);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;
    head.add(eyeL, eyeR);
    group.add(head);

    const legs: THREE.Mesh[] = [];
    const legGeo = new THREE.BoxGeometry(0.18, 0.44, 0.18);
    const legPos = [[-0.2, 0.22, 0.32], [0.2, 0.22, 0.32], [-0.2, 0.22, -0.32], [0.2, 0.22, -0.32]];
    for (const [lx, ly, lz] of legPos) {
      const leg = new THREE.Mesh(legGeo, skinMat);
      leg.position.set(lx, ly, lz);
      group.add(leg);
      legs.push(leg);
    }
    return { group, legs, head };
  }

  private createPigMesh(): { group: THREE.Group; legs: THREE.Mesh[]; head: THREE.Group } {
    const group = new THREE.Group();
    const pink = mat(0xf0a6b0);
    const snoutMat = mat(0xdc8591);
    const dark = mat(0x232323);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.54, 0.96), pink);
    body.position.set(0, 0.56, 0);
    group.add(body);

    const head = new THREE.Group();
    head.position.set(0, 0.72, 0.54);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.44), pink));
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.1), snoutMat);
    snout.position.set(0, -0.06, 0.24);
    head.add(snout);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.04), dark);
    eyeL.position.set(-0.14, 0.06, 0.22);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.14;
    head.add(eyeL, eyeR);
    group.add(head);

    const legs: THREE.Mesh[] = [];
    const legGeo = new THREE.BoxGeometry(0.18, 0.34, 0.18);
    for (const [lx, lz] of [[-0.2, 0.3], [0.2, 0.3], [-0.2, -0.3], [0.2, -0.3]]) {
      const leg = new THREE.Mesh(legGeo, pink);
      leg.position.set(lx, 0.17, lz);
      group.add(leg);
      legs.push(leg);
    }
    return { group, legs, head };
  }

  private createChickenMesh(): { group: THREE.Group; legs: THREE.Mesh[]; head: THREE.Group } {
    const group = new THREE.Group();
    const white = mat(0xf5f5f2);
    const beakMat = mat(0xf2b538);
    const wattleMat = mat(0xd93832);
    const dark = mat(0x1f1f1f);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.46), white);
    body.position.set(0, 0.38, 0);
    group.add(body);

    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.34), mat(0xe6e6e0));
    wingL.position.set(-0.22, 0.4, 0);
    const wingR = wingL.clone();
    wingR.position.x = 0.22;
    group.add(wingL, wingR);

    const head = new THREE.Group();
    head.position.set(0, 0.62, 0.18);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), white));
    const beak = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.12), beakMat);
    beak.position.set(0, -0.02, 0.16);
    const wattle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.06), wattleMat);
    wattle.position.set(0, -0.1, 0.14);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.03), dark);
    eyeL.position.set(-0.08, 0.05, 0.12);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.08;
    head.add(beak, wattle, eyeL, eyeR);
    group.add(head);

    const legs: THREE.Mesh[] = [];
    const legGeo = new THREE.BoxGeometry(0.06, 0.24, 0.06);
    for (const lx of [-0.08, 0.08]) {
      const leg = new THREE.Mesh(legGeo, beakMat);
      leg.position.set(lx, 0.12, 0);
      group.add(leg);
      legs.push(leg);
    }
    return { group, legs, head };
  }

  clear(): void {
    for (const m of this.mobs) this.root.remove(m.group);
    this.mobs = [];
  }

  spawnAround(cx: number, cz: number, getBlock: (x: number, y: number, z: number) => number, count = 10): void {
    this.clear();
    const kinds: MobKind[] = ['sheep', 'pig', 'chicken', 'sheep', 'chicken', 'pig'];
    let placed = 0;
    for (let attempt = 0; attempt < 90 && placed < count; attempt++) {
      const angle = (attempt * 2.399) + Math.random() * 0.4;
      const dist = 5 + (attempt % 5) * 4.2 + Math.random() * 3;
      const wx = Math.floor(cx + Math.cos(angle) * dist);
      const wz = Math.floor(cz + Math.sin(angle) * dist);

      // Find top dry solid block
      let groundY = -1;
      for (let y = 108; y >= 62; y--) {
        const b = getBlock(wx, y, wz);
        if (b === BlockId.WATER) break;
        if (isBlockSolid(b) && b !== BlockId.OAK_LEAVES && b !== BlockId.SPRUCE_LEAVES) {
          groundY = y;
          break;
        }
      }
      if (groundY < 62) continue;
      if (isBlockSolid(getBlock(wx, groundY + 1, wz)) || isBlockSolid(getBlock(wx, groundY + 2, wz))) continue;

      const kind = kinds[placed % kinds.length];
      const built =
        kind === 'sheep' ? this.createSheepMesh() : kind === 'pig' ? this.createPigMesh() : this.createChickenMesh();
      built.group.position.set(wx + 0.5, groundY + 1, wz + 0.5);
      const yaw = Math.random() * Math.PI * 2;
      built.group.rotation.y = yaw;
      this.root.add(built.group);

      this.mobs.push({
        kind,
        group: built.group,
        legs: built.legs,
        head: built.head,
        x: wx + 0.5,
        y: groundY + 1,
        z: wz + 0.5,
        vy: 0,
        yaw,
        targetYaw: yaw,
        speed: kind === 'chicken' ? 1.55 : kind === 'pig' ? 1.25 : 1.1,
        walkPhase: Math.random() * 6,
        stateTimer: 1 + Math.random() * 4,
        walking: Math.random() > 0.4,
        homeX: wx + 0.5,
        homeZ: wz + 0.5,
      });
      placed++;
    }
  }

  update(
    dt: number,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    ambientColor: THREE.Color,
    skyLevel: number,
    getBlock: (x: number, y: number, z: number) => number,
  ): void {
    this.sunLight.position.copy(sunDir).multiplyScalar(30);
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = 1.45 * skyLevel;
    this.ambLight.color.copy(ambientColor);
    this.ambLight.intensity = 0.55 + 0.55 * skyLevel;

    for (const m of this.mobs) {
      m.stateTimer -= dt;
      if (m.stateTimer <= 0) {
        m.walking = !m.walking;
        m.stateTimer = m.walking ? 2.2 + Math.random() * 3.5 : 1.5 + Math.random() * 3.5;
        if (m.walking) {
          const distHome = Math.hypot(m.x - m.homeX, m.z - m.homeZ);
          m.targetYaw = distHome > 18
            ? Math.atan2(m.homeX - m.x, m.homeZ - m.z) + (Math.random() - 0.5) * 0.6
            : Math.random() * Math.PI * 2;
        }
      }

      // Smooth turn toward target yaw
      let diff = m.targetYaw - m.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      m.yaw += diff * Math.min(1, dt * 4.5);

      if (m.walking) {
        const nx = m.x + Math.sin(m.yaw) * m.speed * dt;
        const nz = m.z + Math.cos(m.yaw) * m.speed * dt;
        const bx = Math.floor(nx);
        const bz = Math.floor(nz);
        const by = Math.floor(m.y + 0.1);
        const aheadSolid = isBlockSolid(getBlock(bx, by, bz));
        const aheadUpFree = !isBlockSolid(getBlock(bx, by + 1, bz));
        const aheadWater = getBlock(bx, by - 1, bz) === BlockId.WATER || getBlock(bx, by, bz) === BlockId.WATER;

        if (!aheadWater) {
          if (!aheadSolid) {
            m.x = nx;
            m.z = nz;
          } else if (aheadUpFree) {
            m.vy = Math.max(m.vy, 5.2); // hop up 1-block ledge
            m.x = nx;
            m.z = nz;
          } else {
            m.targetYaw += Math.PI * 0.7;
          }
        } else {
          m.targetYaw += Math.PI * 0.8;
        }

        m.walkPhase += dt * m.speed * 7.5;
        const swing = Math.sin(m.walkPhase) * 0.5;
        for (let i = 0; i < m.legs.length; i++) {
          m.legs[i].rotation.x = i % 2 === 0 ? swing : -swing;
        }
        m.head.rotation.x = Math.sin(m.walkPhase * 0.5) * 0.08;
      } else {
        for (const leg of m.legs) leg.rotation.x *= Math.max(0, 1 - dt * 10);
        m.head.rotation.x = Math.sin(m.stateTimer * 1.4) * 0.12;
      }

      // Gravity & ground settle
      m.vy -= 18 * dt;
      const ny = m.y + m.vy * dt;
      if (isBlockSolid(getBlock(Math.floor(m.x), Math.floor(ny), Math.floor(m.z)))) {
        m.y = Math.floor(ny) + 1;
        m.vy = 0;
      } else {
        m.y = ny;
      }

      m.group.position.set(m.x, m.y, m.z);
      m.group.rotation.y = m.yaw;
    }
  }
}
