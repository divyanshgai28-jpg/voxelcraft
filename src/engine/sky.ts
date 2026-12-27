import * as THREE from 'three';

export interface SkyState {
  skyLevel: number;
  skyTint: THREE.Color;
  skyColorSrgb: THREE.Color;
  fogColorLinear: THREE.Color;
  sunAngle: number;
}

const DAY_SKY = new THREE.Color('#7ec0ee');
const SUNSET_SKY = new THREE.Color('#e38b52');
const NIGHT_SKY = new THREE.Color('#0c1428');
const UNDERWATER_FOG = new THREE.Color('#1d4b8c');
const DAY_TINT = new THREE.Color(1.0, 0.99, 0.96);
const SUNSET_TINT = new THREE.Color(1.0, 0.72, 0.52);
const NIGHT_TINT = new THREE.Color(0.55, 0.68, 0.98);

/**
 * 20-minute day/night sky system: sun, moon, twinkling pixel stars, flat pixel clouds,
 * dynamic horizon color and underwater FogExp2 parameters.
 */
export class SkySystem {
  readonly group = new THREE.Group();
  private sun: THREE.Mesh;
  private moon: THREE.Mesh;
  private stars: THREE.Points;
  private cloudGroup = new THREE.Group();
  private cloudDrift = 0;

  private readonly state: SkyState = {
    skyLevel: 1.0,
    skyTint: new THREE.Color(1, 1, 1),
    skyColorSrgb: DAY_SKY.clone(),
    fogColorLinear: DAY_SKY.clone().convertSRGBToLinear(),
    sunAngle: Math.PI / 2,
  };

  constructor(scene: THREE.Scene) {
    // Sun quad
    const sunGeo = new THREE.PlaneGeometry(18, 18);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff3a8, side: THREE.DoubleSide, depthWrite: false, fog: false });
    this.sun = new THREE.Mesh(sunGeo, sunMat);
    this.group.add(this.sun);

    // Moon quad
    const moonGeo = new THREE.PlaneGeometry(14, 14);
    const moonMat = new THREE.MeshBasicMaterial({ color: 0xdbe6ff, side: THREE.DoubleSide, depthWrite: false, fog: false });
    this.moon = new THREE.Mesh(moonGeo, moonMat);
    this.group.add(this.moon);

    // Pixel starfield
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 140;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xeaf0ff, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(starGeo, starMat);
    this.group.add(this.stars);

    // Flat Minecraft-style pixel clouds
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78, side: THREE.DoubleSide, fog: true });
    for (let i = 0; i < 24; i++) {
      const w = 12 + Math.floor(Math.random() * 20);
      const d = 8 + Math.floor(Math.random() * 14);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d), cloudMat);
      mesh.position.set(
        (Math.random() - 0.5) * 260,
        112 + (i % 3) * 0.4,
        (Math.random() - 0.5) * 260,
      );
      this.cloudGroup.add(mesh);
    }
    scene.add(this.group);
    scene.add(this.cloudGroup);
  }

  /**
   * dayTime: 0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight
   */
  update(dayTime: number, playerX: number, playerY: number, playerZ: number, dt: number, underwater: boolean): SkyState {
    const angle = dayTime * Math.PI * 2;
    this.state.sunAngle = angle;

    // Position sun/moon around player so sky is infinitely far
    this.group.position.set(playerX, playerY, playerZ);
    const orbit = 130;
    const sy = Math.sin(angle);
    const sx = Math.cos(angle);
    this.sun.position.set(sx * orbit, sy * orbit, -25);
    this.sun.lookAt(playerX, playerY, playerZ);

    this.moon.position.set(-sx * orbit, -sy * orbit, 25);
    this.moon.lookAt(playerX, playerY, playerZ);

    // Smooth day/sunset/night blend
    const daylight = THREE.MathUtils.clamp((sy + 0.15) / 0.55, 0, 1);
    const sunsetBand = Math.max(0, 1 - Math.abs(sy) / 0.28);

    this.state.skyColorSrgb.copy(NIGHT_SKY).lerp(DAY_SKY, daylight).lerp(SUNSET_SKY, sunsetBand * 0.65);
    this.state.skyTint.copy(NIGHT_TINT).lerp(DAY_TINT, daylight).lerp(SUNSET_TINT, sunsetBand * 0.55);
    this.state.skyLevel = 0.2 + 0.8 * Math.pow(daylight, 0.85);

    if (underwater) {
      this.state.skyColorSrgb.copy(UNDERWATER_FOG);
      this.state.fogColorLinear.copy(UNDERWATER_FOG).convertSRGBToLinear();
    } else {
      this.state.fogColorLinear.copy(this.state.skyColorSrgb).convertSRGBToLinear();
    }

    (this.stars.material as THREE.PointsMaterial).opacity = THREE.MathUtils.clamp(1 - daylight * 1.6, 0, 0.9);
    this.stars.rotation.z = angle * 0.15;

    // Gentle cloud drift
    this.cloudDrift += dt * 1.8;
    const snapX = Math.floor(playerX / 64) * 64;
    const snapZ = Math.floor(playerZ / 64) * 64;
    this.cloudGroup.position.set(snapX + (this.cloudDrift % 64) - 32, 0, snapZ);

    // Tint clouds gently with daylight
    const firstCloud = this.cloudGroup.children[0] as THREE.Mesh | undefined;
    if (firstCloud) {
      const mat = firstCloud.material as THREE.MeshBasicMaterial;
      mat.color.copy(this.state.skyTint).multiplyScalar(0.3 + 0.7 * this.state.skyLevel);
      mat.opacity = underwater ? 0.15 : 0.78;
    }

    return this.state;
  }
}
