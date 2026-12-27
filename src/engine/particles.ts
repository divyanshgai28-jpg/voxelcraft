import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

/** 3D block breaking particles with gravity and short lifespan */
export class ParticleSystem {
  private particles: Particle[] = [];
  private sharedGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private matCache = new Map<string, THREE.MeshBasicMaterial>();

  constructor(private scene: THREE.Scene) {}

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
    // Safety cap on particle count
    while (this.particles.length > 160) {
      const oldest = this.particles.shift()!;
      this.scene.remove(oldest.mesh);
    }
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 6 * dt;
      p.mesh.rotation.y += 5 * dt;
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(fade * 0.9);
    }
  }
}
