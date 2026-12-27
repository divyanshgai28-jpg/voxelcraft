import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  kind: 'burst' | 'ember' | 'dust' | 'splash';
}

/**
 * Memory-lean pooled particle & weather system:
 * - Pooled meshes capped at 72 active particles (zero GC thrash on phones/tablets)
 * - Sunlit pollen by day, glowing fireflies at night
 * - Dynamic Rain streaks toggleable live
 * - Water splashes, sprint dust puffs, and rising torch embers
 */
export class ParticleSystem {
  private particles: Particle[] = [];
  private freeMeshes: THREE.Mesh[] = [];
  private sharedGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private matCache = new Map<string, THREE.MeshBasicMaterial>();
  private readonly maxActive = 72;

  private moteCount = 52;
  private motePos: Float32Array;
  private motePhase: Float32Array;
  private motes: THREE.Points;
  private moteMat: THREE.PointsMaterial;

  // Lightweight dynamic rain line segments
  private rainCount = 220;
  private rainPos: Float32Array;
  private rainLines: THREE.LineSegments;
  private rainMat: THREE.LineBasicMaterial;
  raining = false;

  constructor(private scene: THREE.Scene) {
    this.motePos = new Float32Array(this.moteCount * 3);
    this.motePhase = new Float32Array(this.moteCount);
    for (let i = 0; i < this.moteCount; i++) {
      this.motePos[i * 3] = (Math.random() - 0.5) * 24;
      this.motePos[i * 3 + 1] = Math.random() * 6;
      this.motePos[i * 3 + 2] = (Math.random() - 0.5) * 24;
      this.motePhase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.motePos, 3));
    this.moteMat = new THREE.PointsMaterial({
      color: 0xffe891, size: 2.8, sizeAttenuation: false,
      transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.motes = new THREE.Points(geo, this.moteMat);
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);

    // Rain geometry (2 vertices per vertical drop)
    this.rainPos = new Float32Array(this.rainCount * 6);
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xaad4f5, transparent: true, opacity: 0.48, depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
  }

  private getMat(colorHex: string): THREE.MeshBasicMaterial {
    let mat = this.matCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex) });
      this.matCache.set(colorHex, mat);
    }
    return mat;
  }

  private allocMesh(mat: THREE.MeshBasicMaterial): THREE.Mesh {
    const recycled = this.freeMeshes.pop();
    if (recycled) {
      recycled.material = mat;
      recycled.visible = true;
      return recycled;
    }
    const m = new THREE.Mesh(this.sharedGeo, mat);
    this.scene.add(m);
    return m;
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, hex: string, maxLife: number, kind: Particle['kind']): void {
    if (this.particles.length >= this.maxActive) {
      const oldest = this.particles.shift()!;
      oldest.mesh.visible = false;
      this.freeMeshes.push(oldest.mesh);
    }
    const mesh = this.allocMesh(this.getMat(hex));
    mesh.position.set(x, y, z);
    this.particles.push({ mesh, vx, vy, vz, life: 0, maxLife, kind });
  }

  spawnBurst(wx: number, wy: number, wz: number, colorHex: string, count = 10): void {
    for (let i = 0; i < count; i++) {
      this.spawn(
        wx + 0.15 + Math.random() * 0.7, wy + 0.15 + Math.random() * 0.7, wz + 0.15 + Math.random() * 0.7,
        (Math.random() - 0.5) * 4.2, 1.5 + Math.random() * 3.2, (Math.random() - 0.5) * 4.2,
        colorHex, 0.35 + Math.random() * 0.28, 'burst',
      );
    }
  }

  spawnEmber(wx: number, wy: number, wz: number): void {
    this.spawn(wx + 0.5, wy + 0.75, wz + 0.5, (Math.random() - 0.5) * 0.25, 0.7 + Math.random() * 0.4, (Math.random() - 0.5) * 0.25, '#ff9b3d', 0.78, 'ember');
  }

  spawnDust(wx: number, wy: number, wz: number, hex = '#c8c4b4'): void {
    this.spawn(wx + (Math.random() - 0.5) * 0.35, wy + 0.08, wz + (Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.9, 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.9, hex, 0.32, 'dust');
  }

  spawnSplash(wx: number, wy: number, wz: number): void {
    for (let i = 0; i < 8; i++) {
      this.spawn(wx + (Math.random() - 0.5) * 0.4, wy + 0.2, wz + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 2.8, 2.5 + Math.random() * 2.5, (Math.random() - 0.5) * 2.8, '#9ad5ff', 0.4, 'splash');
    }
  }

  update(dt: number, px = 0, py = 70, pz = 0, daylight = 1.0): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.mesh.visible = false;
        this.freeMeshes.push(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind === 'burst' || p.kind === 'splash') p.vy -= 17 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.kind === 'burst') {
        p.mesh.rotation.x += 5 * dt;
        p.mesh.rotation.y += 4 * dt;
      }
      const fade = 1 - p.life / p.maxLife;
      const base = p.kind === 'ember' ? 0.3 : p.kind === 'dust' ? 0.48 : 0.85;
      p.mesh.scale.setScalar(fade * base);
    }

    // Fireflies / pollen
    const attr = this.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
    const isNight = daylight < 0.5;
    this.motes.visible = !this.raining;
    if (this.motes.visible) {
      this.moteMat.color.setHex(isNight ? 0xd9ff66 : 0xfff0b3);
      this.moteMat.opacity = isNight ? 0.92 : 0.38;
      this.moteMat.size = isNight ? 4.6 : 2.2;
      for (let i = 0; i < this.moteCount; i++) {
        this.motePhase[i] += dt * (isNight ? 2.1 : 0.9);
        let x = this.motePos[i * 3] + Math.sin(this.motePhase[i]) * dt * 0.6;
        let y = this.motePos[i * 3 + 1] + Math.cos(this.motePhase[i] * 1.3) * dt * 0.3;
        let z = this.motePos[i * 3 + 2] + Math.cos(this.motePhase[i] * 0.8) * dt * 0.6;
        if (Math.abs(x - px) > 12) x = px - 12 + Math.random() * 24;
        if (Math.abs(z - pz) > 12) z = pz - 12 + Math.random() * 24;
        if (y - py > 6 || y - py < -1.5) y = py + 0.5 + Math.random() * 4.5;
        this.motePos[i * 3] = x; this.motePos[i * 3 + 1] = y; this.motePos[i * 3 + 2] = z;
      }
      attr.needsUpdate = true;
    }

    // Dynamic rain weather streaks
    this.rainLines.visible = this.raining;
    if (this.raining) {
      const rAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.rainCount; i++) {
        const bi = i * 6;
        let rx = this.rainPos[bi];
        let ry = this.rainPos[bi + 1] - 26 * dt;
        let rz = this.rainPos[bi + 2];
        if (ry < py - 6 || Math.abs(rx - px) > 18 || Math.abs(rz - pz) > 18 || (rx === 0 && ry === 0)) {
          rx = px - 16 + Math.random() * 32;
          ry = py + 6 + Math.random() * 14;
          rz = pz - 16 + Math.random() * 32;
        }
        this.rainPos[bi] = rx; this.rainPos[bi + 1] = ry; this.rainPos[bi + 2] = rz;
        this.rainPos[bi + 3] = rx - 0.14; this.rainPos[bi + 4] = ry - 0.95; this.rainPos[bi + 5] = rz;
      }
      rAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.sharedGeo.dispose();
    this.motes.geometry.dispose();
    this.moteMat.dispose();
    this.rainLines.geometry.dispose();
    this.rainMat.dispose();
    for (const m of this.matCache.values()) m.dispose();
    this.matCache.clear();
  }
}
