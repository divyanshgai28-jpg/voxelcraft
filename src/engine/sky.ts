import * as THREE from 'three';

export interface SkyState {
  skyLevel: number;
  skyTint: THREE.Color;
  skyColorSrgb: THREE.Color;
  fogColorLinear: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  ambientColor: THREE.Color;
  horizonGlow: THREE.Color;
  sunAngle: number;
  daylight: number;
  sunsetFactor: number;
}

const DAY_ZENITH = new THREE.Color('#3b7bd6');
const DAY_HORIZON = new THREE.Color('#b6dbf5');
const SUNSET_ZENITH = new THREE.Color('#2a3566');
const SUNSET_HORIZON = new THREE.Color('#f4934f');
const NIGHT_ZENITH = new THREE.Color('#060b1c');
const NIGHT_HORIZON = new THREE.Color('#131f3d');
const UNDERWATER_FOG = new THREE.Color('#12497a');

const DAY_SUN_COL = new THREE.Color('#fff5db');
const SUNSET_SUN_COL = new THREE.Color('#ff9d52');
const NIGHT_SUN_COL = new THREE.Color('#7c9ce0');

const DAY_AMB_COL = new THREE.Color('#8cb5e0');
const SUNSET_AMB_COL = new THREE.Color('#5a6094');
const NIGHT_AMB_COL = new THREE.Color('#142142');
const WHITE_COL = new THREE.Color('#ffffff');
const RAIN_ZENITH = new THREE.Color('#475769');
const RAIN_HORIZON = new THREE.Color('#748596');

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlow;
  uniform vec3 uMoonDir;
  uniform float uSunset;
  uniform float uDaylight;
  uniform float uUnderwater;
  uniform float uTime;

  varying vec3 vDir;

  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y, 0.0, 1.0);
    // Crisp atmospheric gradient
    vec3 sky = mix(uHorizon, uZenith, pow(h, 0.58));

    // Subtle below-horizon bounce so looking down near void matches horizon fog
    if (dir.y < 0.0) {
      sky = mix(uHorizon, uHorizon * 0.65, clamp(-dir.y * 2.5, 0.0, 1.0));
    }

    // Mie forward scattering solar halo + horizon warmth
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float sunHalo = pow(sunDot, 7.0) * (0.38 + uSunset * 0.52);
    float sunCore = pow(sunDot, 160.0) * (0.95 + uDaylight * 0.35);
    sky += uSunGlow * (sunHalo + sunCore);

    // Extra warm golden band along the horizon facing the sun
    float band = pow(1.0 - abs(dir.y), 4.0) * pow(sunDot, 2.0) * uSunset * 0.65;
    sky += vec3(1.0, 0.52, 0.22) * band;

    // Soft silver moon glow at night
    float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
    float moonHalo = pow(moonDot, 16.0) * (1.0 - uDaylight) * 0.32;
    sky += vec3(0.55, 0.72, 1.0) * moonHalo;

    // Subtle Milky Way glow band across night zenith
    float nightVis = clamp(1.0 - uDaylight * 1.4, 0.0, 1.0);
    float mw = exp(-pow(dir.x * 1.2 + dir.z * 0.7 - 0.15, 2.0) * 6.0) * smoothstep(0.05, 0.6, dir.y);
    float shimmer = 0.7 + 0.3 * sin(dir.x * 26.0 + dir.z * 18.0 + uTime * 0.15);
    sky += vec3(0.10, 0.13, 0.24) * mw * shimmer * nightVis;

    if (uUnderwater > 0.5) {
      sky = mix(vec3(0.04, 0.18, 0.36), vec3(0.10, 0.36, 0.58), clamp(dir.y * 0.8 + 0.4, 0.0, 1.0));
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

/**
 * Atmospheric Rayleigh/Mie sky dome + blocky glowing sun/moon + twinkling stars + layered 3D pixel clouds.
 */
export class SkySystem {
  readonly group = new THREE.Group();
  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private sun: THREE.Mesh;
  private moon: THREE.Mesh;
  private stars: THREE.Points;
  private cloudGroup = new THREE.Group();
  private cloudTopMat: THREE.MeshBasicMaterial;
  private cloudBotMat: THREE.MeshBasicMaterial;
  private cloudDrift = 0;

  private readonly state: SkyState = {
    skyLevel: 1.0,
    skyTint: new THREE.Color(1, 1, 1),
    skyColorSrgb: DAY_HORIZON.clone(),
    fogColorLinear: DAY_HORIZON.clone().convertSRGBToLinear(),
    sunDir: new THREE.Vector3(0.5, 0.8, 0.2).normalize(),
    sunColor: DAY_SUN_COL.clone(),
    ambientColor: DAY_AMB_COL.clone(),
    horizonGlow: DAY_HORIZON.clone(),
    sunAngle: Math.PI / 2,
    daylight: 1.0,
    sunsetFactor: 0.0,
  };

  private readonly tmpZenith = new THREE.Color();
  private readonly tmpHorizon = new THREE.Color();
  private readonly tmpMoonDir = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    // Atmospheric scattering sky dome
    this.domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: DAY_ZENITH.clone() },
        uHorizon: { value: DAY_HORIZON.clone() },
        uSunDir: { value: this.state.sunDir.clone() },
        uSunGlow: { value: DAY_SUN_COL.clone() },
        uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
        uSunset: { value: 0.0 },
        uDaylight: { value: 1.0 },
        uUnderwater: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(190, 24, 16), this.domeMat);
    this.dome.renderOrder = -10;
    this.group.add(this.dome);

    // Crisp blocky sunlit sun
    this.sun = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff8c8, side: THREE.DoubleSide, depthWrite: false, fog: false }),
    );
    this.group.add(this.sun);

    // Crisp blocky moon
    this.moon = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.MeshBasicMaterial({ color: 0xe4edff, side: THREE.DoubleSide, depthWrite: false, fog: false }),
    );
    this.group.add(this.moon);

    // Twinkling multi-tint starfield
    const starCount = 480;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const palette = [
      [1, 1, 1],
      [0.78, 0.88, 1.0],
      [1.0, 0.94, 0.78],
    ];
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 155;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 6;
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const p = palette[i % palette.length];
      starCol[i * 3] = p[0];
      starCol[i * 3 + 1] = p[1];
      starCol[i * 3 + 2] = p[2];
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        vertexColors: true,
        size: 1.8,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
      }),
    );
    this.group.add(this.stars);

    // Layered 3D volumetric-style clouds (bright sunlit top + softly shaded underside)
    this.cloudTopMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.86, fog: true });
    this.cloudBotMat = new THREE.MeshBasicMaterial({ color: 0xd0ddee, transparent: true, opacity: 0.72, fog: true });
    for (let i = 0; i < 30; i++) {
      const w = 14 + Math.floor(Math.random() * 24);
      const d = 10 + Math.floor(Math.random() * 16);
      const px = (Math.random() - 0.5) * 280;
      const py = 108 + (i % 3) * 3.5;
      const pz = (Math.random() - 0.5) * 280;

      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d), this.cloudTopMat);
      top.position.set(px, py + 1.1, pz);
      const bot = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 1.3, d * 0.92), this.cloudBotMat);
      bot.position.set(px, py - 0.6, pz);
      this.cloudGroup.add(top);
      this.cloudGroup.add(bot);
    }

    scene.add(this.group);
    scene.add(this.cloudGroup);
  }

  /**
   * dayTime: 0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight
   */
  update(dayTime: number, playerX: number, playerY: number, playerZ: number, dt: number, underwater: boolean, raining = false): SkyState {
    const angle = dayTime * Math.PI * 2;
    this.state.sunAngle = angle;

    this.group.position.set(playerX, playerY, playerZ);
    const orbit = 145;
    const sy = Math.sin(angle);
    const sx = Math.cos(angle);
    const sz = -0.72;
    this.state.sunDir.set(sx, sy, sz).normalize();
    this.tmpMoonDir.copy(this.state.sunDir).negate();

    this.sun.position.copy(this.state.sunDir).multiplyScalar(orbit);
    this.sun.lookAt(playerX, playerY, playerZ);
    this.moon.position.copy(this.tmpMoonDir).multiplyScalar(orbit);
    this.moon.lookAt(playerX, playerY, playerZ);

    const daylight = THREE.MathUtils.clamp((sy + 0.14) / 0.54, 0, 1);
    const sunsetBand = Math.max(0, 1 - Math.abs(sy - 0.04) / 0.3);
    this.state.daylight = daylight;
    this.state.sunsetFactor = sunsetBand;

    this.tmpZenith.copy(NIGHT_ZENITH).lerp(DAY_ZENITH, daylight).lerp(SUNSET_ZENITH, sunsetBand * 0.45);
    this.tmpHorizon.copy(NIGHT_HORIZON).lerp(DAY_HORIZON, daylight).lerp(SUNSET_HORIZON, sunsetBand * 0.85);
    if (raining && !underwater) {
      const overcastMix = 0.62 * (0.35 + 0.65 * daylight);
      this.tmpZenith.lerp(RAIN_ZENITH, overcastMix);
      this.tmpHorizon.lerp(RAIN_HORIZON, overcastMix);
    }

    this.state.sunColor.copy(NIGHT_SUN_COL).lerp(DAY_SUN_COL, daylight).lerp(SUNSET_SUN_COL, sunsetBand * 0.85);
    this.state.ambientColor.copy(NIGHT_AMB_COL).lerp(DAY_AMB_COL, daylight).lerp(SUNSET_AMB_COL, sunsetBand * 0.6);
    this.state.horizonGlow.copy(this.tmpHorizon);

    this.state.skyTint.copy(this.state.sunColor);
    this.state.skyLevel = 0.14 + 0.86 * Math.pow(daylight, 0.85);

    if (underwater) {
      this.state.skyColorSrgb.copy(UNDERWATER_FOG);
      this.state.fogColorLinear.copy(UNDERWATER_FOG).convertSRGBToLinear();
    } else {
      this.state.skyColorSrgb.copy(this.tmpHorizon);
      this.state.fogColorLinear.copy(this.tmpHorizon).convertSRGBToLinear();
    }

    // Update dome uniforms
    this.domeMat.uniforms.uZenith.value.copy(this.tmpZenith);
    this.domeMat.uniforms.uHorizon.value.copy(this.tmpHorizon);
    this.domeMat.uniforms.uSunDir.value.copy(this.state.sunDir);
    this.domeMat.uniforms.uSunGlow.value.copy(this.state.sunColor);
    this.domeMat.uniforms.uMoonDir.value.copy(this.tmpMoonDir);
    this.domeMat.uniforms.uSunset.value = raining ? sunsetBand * 0.25 : sunsetBand;
    this.domeMat.uniforms.uDaylight.value = daylight;
    this.domeMat.uniforms.uUnderwater.value = underwater ? 1.0 : 0.0;
    this.domeMat.uniforms.uTime.value += dt;

    this.sun.visible = !underwater && !raining && sy > -0.18;
    this.moon.visible = !underwater && !raining && sy < 0.18;
    (this.stars.material as THREE.PointsMaterial).opacity = underwater || raining
      ? 0
      : THREE.MathUtils.clamp(1 - daylight * 1.55, 0, 0.95);
    this.stars.rotation.z = angle * 0.12;

    // Gentle cloud drift + sun/ambient shading on cloud layers
    this.cloudDrift += dt * 2.2;
    const snapX = Math.floor(playerX / 64) * 64;
    const snapZ = Math.floor(playerZ / 64) * 64;
    this.cloudGroup.position.set(snapX + (this.cloudDrift % 64) - 32, 0, snapZ);

    this.cloudTopMat.color.copy(this.state.sunColor).lerp(raining ? RAIN_HORIZON : WHITE_COL, raining ? 0.65 : 0.25);
    this.cloudTopMat.opacity = underwater ? 0.08 : (raining ? 0.72 : 0.55) + 0.28 * daylight;
    this.cloudBotMat.color.copy(this.state.ambientColor).lerp(this.tmpHorizon, 0.35);
    this.cloudBotMat.opacity = underwater ? 0.05 : (raining ? 0.65 : 0.42) + 0.26 * daylight;

    return this.state;
  }

  setCloudsVisible(visible: boolean): void {
    this.cloudGroup.visible = visible;
  }
}
