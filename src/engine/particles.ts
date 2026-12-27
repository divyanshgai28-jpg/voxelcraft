import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

/** 3D block breaking particles + sunlit meadow pollen + glowing dusk/night fireflies */
export class ParticleSystem {
  private particles: Particle[] = [];
  private sharedGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private matCache = new Map<string, THREE.MeshBasicMaterial>();

  // Ambient firefly / pollen motes
  private moteCount = 65;
  private motePos: Float32Array;
  private motePhase: Float32Array;
  private motes: THREE.Points;
  private moteMat: THREE.PointsMaterial;
  private moteOrigin = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    this.motePos = new Float32Array(this.moteCount * 3);
    this.motePhase = new Float32Array(this.moteCount);
    for (let i = 0; i < this.moteCount; i++) {
      this.motePos[i * 3] = (Math.random() - 0.5) * 30;
      this.motePos[i * 3 + 1] = (Math.random() - 0.3) * 10;
      this.motePos[i * 3 + 2] = (Math.random() - 0.5) * 30;
      this.motePhase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.motePos, 3));
    this.moteMat = new THREE.PointsMaterial({
      color: 0xffe891,
      size: 2.8,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.motes = new THREE.Points(geo, this.moteMat);
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);
  }

  spawnBurst(wx: number, wy: number, wz: number, colorHex: string, count = 12): void {
    let mat = this.matCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex) });
      this.matCache.set(colorHex, mat);
    }
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sharedGeo, mat);
      mesh.position.set(
        wx + 0.15 + Math.random() * 0.7,
        wy + 0.15 + Math.random() * 0.7,
        wz + 0.15 + Math.random() * 0.7,
      );
      const scale = 0.65 + Math.random() * 0.75;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 4.2,
        vy: 1.5 + Math.random() * 3.5,
        vz: (Math.random() - 0.5) * 4.2,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.32,
      });
    }
    while (this.particles.length > 160) {
      const oldest = this.particles.shift()!;
      this.scene.remove(oldest.mesh);
    }
  }

  spawnEmber(wx: number, wy: number, wz: number): void {
    let mat = this.matCache.get('#ff9b3d');
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9b3d') });
      this.matCache.set('#ff9b3d', mat);
    }
    const mesh = new THREE.Mesh(this.sharedGeo, mat);
    mesh.scale.setScalar(0.32);
    mesh.position.set(wx + 0.5, wy + 0.75, wz + 0.5);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 0.25,
      vy: 0.7 + Math.random() * 0.45,
      vz: (Math.random() - 0.5) * 0.25,
      life: 0,
      maxLife: 0.75 + Math.random() * 0.4,
    });
  }

  update(dt: number, px = 0, py = 70, pz = 0, daylight = 1.0): void {
    // Update block burst & ember particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      const isEmber = p.maxLife > 0.7;
      if (!isEmber) p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 5 * dt;
      p.mesh.rotation.y += 4 * dt;
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(fade * (isEmber ? 0.32 : 0.9));
    }

    // Drift ambient pollen (day) or fireflies (dusk/night)
    this.moteOrigin.set(px, py + 1.5, pz);
    const attr = this.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
    const isNight = daylight < 0.5;
    this.moteMat.color.setHex(isNight ? 0xd9ff66 : 0xfff0b3);
    this.moteMat.opacity = isNight ? 0.95 : 0.4;
    this.moteMat.size = isNight ? 4.8 : 2.2;

    for (let i = 0; i < this.moteCount; i++) {
      this.motePhase[i] += dt * (isNight ? 2.1 : 0.9);
      let x = this.motePos[i * 3] + Math.sin(this.motePhase[i]) * dt * 0.65;
      let y = this.motePos[i * 3 + 1] + Math.cos(this.motePhase[i] * 1.3) * dt * 0.35;
      let z = this.motePos[i * 3 + 2] + Math.cos(this.motePhase[i] * 0.8) * dt * 0.65;
      if (x - px > 12) x = px - 12 + Math.random() * 24;
      if (x - px < -12) x = px - 12 + Math.random() * 24;
      if (z - pz > 12) z = pz - 12 + Math.random() * 24;
      if (z - pz < -12) z = pz - 12 + Math.random() * 24;
      if (y - py > 6 || y - py < -1.5) y = py + 0.5 + Math.random() * 4.5;
      this.motePos[i * 3] = x;
      this.motePos[i * 3 + 1] = y;
      this.motePos[i * 3 + 2] = z;
    }
    attr.needsUpdate = true;
    void this.moteOrigin;
  }
}
