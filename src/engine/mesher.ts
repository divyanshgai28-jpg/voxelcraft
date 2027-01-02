import * as THREE from 'three';
import { BlockId, Tile, getBlockDef, isBlockOpaque } from '../blocks/blockRegistry';
import {
  AO_CURVE,
  ATLAS_TILES_PER_ROW,
  CHUNK_SIZE,
  FACE_SHADE,
  WATER_TOP_HEIGHT,
  WORLD_HEIGHT,
} from '../constants';
import { TileUV } from './atlas';
import { Chunk } from './chunk';

export interface MeshWorldReader {
  getBlock(wx: number, wy: number, wz: number): number;
  getSkyLight(wx: number, wy: number, wz: number): number;
  getBlockLight(wx: number, wy: number, wz: number): number;
}

interface FaceDef {
  dir: [number, number, number];
  shade: number;
  corners: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  aoOffsets: Array<[[number, number, number], [number, number, number], [number, number, number]]>;
  uvIdx: 'top' | 'bottom' | 'side' | 'front';
}

const FACES: ReadonlyArray<FaceDef> = [
  {
    dir: [0, 1, 0],
    shade: FACE_SHADE.TOP,
    corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
    aoOffsets: [
      [[-1, 1, 0], [0, 1, 1], [-1, 1, 1]],
      [[1, 1, 0], [0, 1, 1], [1, 1, 1]],
      [[1, 1, 0], [0, 1, -1], [1, 1, -1]],
      [[-1, 1, 0], [0, 1, -1], [-1, 1, -1]],
    ],
    uvIdx: 'top',
  },
  {
    dir: [0, -1, 0],
    shade: FACE_SHADE.BOTTOM,
    corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    aoOffsets: [
      [[-1, -1, 0], [0, -1, -1], [-1, -1, -1]],
      [[1, -1, 0], [0, -1, -1], [1, -1, -1]],
      [[1, -1, 0], [0, -1, 1], [1, -1, 1]],
      [[-1, -1, 0], [0, -1, 1], [-1, -1, 1]],
    ],
    uvIdx: 'bottom',
  },
  {
    dir: [1, 0, 0],
    shade: FACE_SHADE.X,
    corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
    aoOffsets: [
      [[1, -1, 0], [1, 0, 1], [1, -1, 1]],
      [[1, -1, 0], [1, 0, -1], [1, -1, -1]],
      [[1, 1, 0], [1, 0, -1], [1, 1, -1]],
      [[1, 1, 0], [1, 0, 1], [1, 1, 1]],
    ],
    uvIdx: 'side',
  },
  {
    dir: [-1, 0, 0],
    shade: FACE_SHADE.X,
    corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
    aoOffsets: [
      [[-1, -1, 0], [-1, 0, -1], [-1, -1, -1]],
      [[-1, -1, 0], [-1, 0, 1], [-1, -1, 1]],
      [[-1, 1, 0], [-1, 0, 1], [-1, 1, 1]],
      [[-1, 1, 0], [-1, 0, -1], [-1, 1, -1]],
    ],
    uvIdx: 'side',
  },
  {
    dir: [0, 0, 1],
    shade: FACE_SHADE.Z,
    corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
    aoOffsets: [
      [[-1, 0, 1], [0, -1, 1], [-1, -1, 1]],
      [[1, 0, 1], [0, -1, 1], [1, -1, 1]],
      [[1, 0, 1], [0, 1, 1], [1, 1, 1]],
      [[-1, 0, 1], [0, 1, 1], [-1, 1, 1]],
    ],
    uvIdx: 'front',
  },
  {
    dir: [0, 0, -1],
    shade: FACE_SHADE.Z,
    corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
    aoOffsets: [
      [[1, 0, -1], [0, -1, -1], [1, -1, -1]],
      [[-1, 0, -1], [0, -1, -1], [-1, -1, -1]],
      [[-1, 0, -1], [0, 1, -1], [-1, 1, -1]],
      [[1, 0, -1], [0, 1, -1], [1, 1, -1]],
    ],
    uvIdx: 'side',
  },
];

interface GeoBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  aoShade: number[];
  light: number[]; // sky (0..1), block (0..1)
  flags: number[]; // x = animType (0 solid, 1 plant sway, 2 leaf sway, 3 water wave, 4 emitter), y = gloss (0..1)
  indices: number[];
}

const makeBuffers = (): GeoBuffers => ({
  positions: [],
  normals: [],
  uvs: [],
  aoShade: [],
  light: [],
  flags: [],
  indices: [],
});

function buildBufferGeometry(buf: GeoBuffers): THREE.BufferGeometry | null {
  if (buf.positions.length === 0) return null;
  const vertCount = buf.positions.length / 3;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('aAoShade', new THREE.Float32BufferAttribute(buf.aoShade, 1));
  geo.setAttribute('aLight', new THREE.Float32BufferAttribute(buf.light, 2));
  geo.setAttribute('aFlags', new THREE.Float32BufferAttribute(buf.flags, 2));
  if (vertCount <= 65535) {
    geo.setIndex(new THREE.Uint16BufferAttribute(buf.indices, 1));
  } else {
    geo.setIndex(new THREE.Uint32BufferAttribute(buf.indices, 1));
  }
  geo.computeBoundingSphere();
  return geo;
}

function vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) return 0;
  return 3 - ((side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0));
}

export interface ChunkMaterials {
  opaque: THREE.ShaderMaterial;
  transparent: THREE.ShaderMaterial;
  updateUniforms(opts: {
    skyLevel: number;
    skyColor: THREE.Color;
    fogColor: THREE.Color;
    sunDir: THREE.Vector3;
    sunColor: THREE.Color;
    ambientColor: THREE.Color;
    sunsetFactor: number;
    fogNear: number;
    fogFar: number;
    fogDensity: number;
    underwater: boolean;
    time: number;
    fancyLeaves: boolean;
    shadersEnabled: boolean;
  }): void;
}

const TERRAIN_VERT = /* glsl */ `
  attribute float aAoShade;
  attribute vec2 aLight;
  attribute vec2 aFlags;

  uniform float uTime;
  uniform float uShaders;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vAoShade;
  varying vec2 vLight;
  varying float vFogDepth;
  varying float vGloss;
  varying float vIsEmitter;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    if (uShaders > 0.5) {
      if (aFlags.x > 0.5 && aFlags.x < 1.5) {
        // Waving tall grass, flowers, saplings
        float sway = sin(uTime * 2.1 + wp.x * 0.7 + wp.z * 0.55) * 0.085
                   + cos(uTime * 1.4 + wp.z * 0.9) * 0.035;
        wp.x += sway;
        wp.z += sway * 0.6;
      } else if (aFlags.x > 1.5 && aFlags.x < 2.5) {
        // Subtle breeze rustle in tree leaf canopies
        wp.x += sin(uTime * 1.5 + wp.x * 0.45 + wp.y * 0.6 + wp.z * 0.35) * 0.025;
        wp.y += cos(uTime * 1.2 + wp.x * 0.5 + wp.z * 0.5) * 0.012;
      } else if (aFlags.x > 2.5 && aFlags.x < 3.5) {
        // Undulating shader water waves
        float w = sin(wp.x * 0.95 + uTime * 2.0) * 0.036
                + cos(wp.z * 0.85 - uTime * 1.65) * 0.028
                + sin((wp.x + wp.z) * 0.5 + uTime * 1.15) * 0.018;
        wp.y += w;
      }
    }

    vWorldPos = wp.xyz;
    vNormal = normal;
    vUv = uv;
    vAoShade = aAoShade;
    vLight = aLight;
    vGloss = aFlags.y;
    vIsEmitter = step(3.5, aFlags.x) + step(4.5, aFlags.x);

    vec4 mvPos = viewMatrix * wp;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const COMMON_GLSL = /* glsl */ `
  vec3 acesFilm(vec3 x) {
    float a = 2.51;
    float b = 0.03;
    float c = 2.43;
    float d = 0.59;
    float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }
`;

const TERRAIN_FRAG_OPAQUE = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uSkyLevel;
  uniform vec3 uSkyTint;
  uniform vec3 uFogColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbientColor;
  uniform float uSunset;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uFogDensity;
  uniform float uUnderwater;
  uniform float uFancyLeaves;
  uniform float uTime;
  uniform float uShaders;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vAoShade;
  varying vec2 vLight;
  varying float vFogDepth;
  varying float vGloss;
  varying float vIsEmitter;

  ${COMMON_GLSL}

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);
    if (uFancyLeaves > 0.5) {
      if (tex.a < 0.5) discard;
    } else if (tex.a < 0.1) {
      tex.rgb = vec3(0.08, 0.22, 0.06);
      tex.a = 1.0;
    }

    vec3 n = normalize(vNormal);
    vec3 sDir = normalize(uSunDir);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);

    // Classic vs Vibrant Shader lighting
    float skyB = pow(0.84, 15.0 * (1.0 - vLight.x)) * uSkyLevel;
    float flicker = 1.0 + 0.06 * sin(uTime * 7.6 + vWorldPos.x * 1.9 + vWorldPos.z * 2.1) * step(0.08, vLight.y);
    float blkB = pow(0.82, 15.0 * (1.0 - vLight.y)) * flicker;

    vec3 lit;
    if (vIsEmitter > 1.5) {
      // Flowing molten Lava glow (warm pulsing crust & golden magma veins)
      float pulse = 0.92 + 0.14 * sin(uTime * 3.1 + vWorldPos.x * 1.7 + vWorldPos.z * 1.5);
      lit = tex.rgb * vec3(1.45, 1.08, 0.72) * pulse;
    } else if (uShaders > 0.5) {
      // Dynamic sun-direction diffuse + cool sky hemisphere ambient
      float ndl = max(dot(n, sDir), 0.0);
      float sunMask = smoothstep(0.45, 0.96, vLight.x) * smoothstep(-0.08, 0.2, sDir.y);
      float hemi = n.y * 0.35 + 0.65;
      vec3 amb = uAmbientColor * skyB * hemi * 0.85;
      vec3 sunLight = uSunColor * ndl * sunMask * (0.95 + uSunset * 0.25) * skyB;
      vec3 blkCol = blkB * vec3(1.15, 0.68, 0.32) * 1.15;

      vec3 totalLight = amb + sunLight + blkCol + vec3(0.032, 0.036, 0.055);
      // Warm rim boost for emissive blocks (torches, glowstone, lit furnaces)
      totalLight = mix(totalLight, vec3(1.45, 1.05, 0.68), vIsEmitter);

      lit = tex.rgb * totalLight * mix(vAoShade, 1.0, vIsEmitter * 0.9);

      // Subtle metallic/crystal specular highlight on ores, gold, iron, diamond
      if (vGloss > 0.05 && sunMask > 0.1) {
        vec3 halfVec = normalize(sDir + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 28.0) * vGloss * 0.6 * sunMask * uSkyLevel;
        lit += uSunColor * spec;
      }
      // Gentle underwater caustic projection on submerged blocks
      if (uUnderwater > 0.5) {
        float c = sin(vWorldPos.x * 2.4 + uTime * 2.0) * cos(vWorldPos.z * 2.2 - uTime * 1.8);
        lit += vec3(0.06, 0.16, 0.22) * max(0.0, c) * vLight.x;
      }
    } else {
      vec3 lightColor = max(skyB * uSkyTint, blkB * vec3(1.0, 0.72, 0.42));
      lightColor = max(lightColor, vec3(0.055, 0.06, 0.085));
      lit = tex.rgb * lightColor * vAoShade;
    }

    // Sun-tinted directional aerial perspective fog (golden mist looking toward sun!)
    float fogFactor;
    vec3 fogTarget = uFogColor;
    if (uUnderwater > 0.5) {
      fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    } else {
      fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
      if (uShaders > 0.5) {
        float sunAhead = pow(max(dot(-viewDir, sDir), 0.0), 3.0);
        fogTarget = mix(uFogColor, uSunColor * 0.92, sunAhead * (0.28 + uSunset * 0.45));
      }
    }

    vec3 finalLin = mix(lit, fogTarget, clamp(fogFactor, 0.0, 1.0));
    if (uShaders > 0.5) {
      finalLin = acesFilm(finalLin * 1.08);
    }
    gl_FragColor = vec4(pow(max(finalLin, 0.0), vec3(1.0 / 2.2)), 1.0);
  }
`;

const TERRAIN_FRAG_TRANSPARENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uSkyLevel;
  uniform vec3 uSkyTint;
  uniform vec3 uFogColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbientColor;
  uniform float uSunset;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uFogDensity;
  uniform float uUnderwater;
  uniform float uTime;
  uniform float uShaders;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vAoShade;
  varying vec2 vLight;
  varying float vFogDepth;
  varying float vGloss;

  ${COMMON_GLSL}

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);
    bool isWater = tex.b > tex.r * 1.25;
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 sDir = normalize(uSunDir);

    float skyB = pow(0.84, 15.0 * (1.0 - vLight.x)) * uSkyLevel;
    float blkB = pow(0.82, 15.0 * (1.0 - vLight.y));
    vec3 baseLight = max(skyB * mix(uSkyTint, uAmbientColor + uSunColor * 0.55, uShaders), blkB * vec3(1.0, 0.72, 0.42));
    baseLight = max(baseLight, vec3(0.06, 0.075, 0.11));

    vec3 rgb = tex.rgb;
    float alpha = tex.a;

    if (isWater && uShaders > 0.5) {
      // Animated procedural water normal perturbation for rippling sunlight reflections
      float w1 = sin(vWorldPos.x * 2.1 + uTime * 2.3 + vWorldPos.z * 0.7);
      float w2 = cos(vWorldPos.z * 2.4 - uTime * 1.9 + vWorldPos.x * 0.9);
      vec3 n = normalize(vec3((w1 - w2) * 0.11, 1.0, (w1 + w2) * 0.11));

      // Crystal turquoise shallow tint
      float caustic = 0.90 + 0.16 * max(0.0, w1 * w2);
      vec3 waterCol = vec3(0.08, 0.34, 0.62) * caustic * baseLight;

      // Fresnel reflection of the dynamic sunlit sky/horizon
      float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
      fresnel = clamp(fresnel * 0.85 + 0.12, 0.12, 0.88);
      vec3 reflectSky = mix(uFogColor, uSunColor * 0.75, uSunset * 0.45);
      rgb = mix(waterCol, reflectSky, fresnel);

      // Sparkling specular sun glitter path across the water
      vec3 halfVec = normalize(sDir + viewDir);
      float spec = pow(max(dot(n, halfVec), 0.0), 96.0) * smoothstep(-0.04, 0.25, sDir.y) * vLight.x;
      rgb += uSunColor * spec * 1.9;

      alpha = mix(0.56, 0.88, fresnel);
    } else if (isWater) {
      float shimmer = 0.94 + 0.06 * sin(uTime * 2.4 + vWorldPos.x * 3.0 + vWorldPos.z * 2.5);
      rgb = rgb * shimmer * baseLight * vAoShade;
      alpha = 0.68;
    } else {
      rgb = rgb * baseLight * vAoShade;
      if (vGloss > 0.1 && uShaders > 0.5) {
        vec3 halfVec = normalize(sDir + viewDir);
        float spec = pow(max(dot(normalize(vNormal), halfVec), 0.0), 42.0) * 0.45 * uSkyLevel;
        rgb += uSunColor * spec;
      }
    }

    float fogFactor;
    vec3 fogTarget = uFogColor;
    if (uUnderwater > 0.5) {
      fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    } else {
      fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
      if (uShaders > 0.5) {
        float sunAhead = pow(max(dot(-viewDir, sDir), 0.0), 3.0);
        fogTarget = mix(uFogColor, uSunColor * 0.92, sunAhead * (0.28 + uSunset * 0.45));
      }
    }

    vec3 finalLin = mix(rgb, fogTarget, clamp(fogFactor, 0.0, 1.0));
    if (uShaders > 0.5) {
      finalLin = acesFilm(finalLin * 1.08);
    }
    gl_FragColor = vec4(pow(max(finalLin, 0.0), vec3(1.0 / 2.2)), alpha);
  }
`;

export function createChunkMaterials(atlasTexture: THREE.CanvasTexture): ChunkMaterials {
  const sharedUniforms = () => ({
    uAtlas: { value: atlasTexture },
    uSkyLevel: { value: 1.0 },
    uSkyTint: { value: new THREE.Color(1, 1, 1) },
    uFogColor: { value: new THREE.Color(0xb6dbf5).convertSRGBToLinear() },
    uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.2).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.96, 0.86) },
    uAmbientColor: { value: new THREE.Color(0.55, 0.71, 0.88) },
    uSunset: { value: 0.0 },
    uFogNear: { value: 42 },
    uFogFar: { value: 78 },
    uFogDensity: { value: 0.09 },
    uUnderwater: { value: 0.0 },
    uTime: { value: 0.0 },
    uFancyLeaves: { value: 1.0 },
    uShaders: { value: 1.0 },
  });

  const opaque = new THREE.ShaderMaterial({
    uniforms: sharedUniforms(),
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG_OPAQUE,
    side: THREE.FrontSide,
    depthWrite: true,
    transparent: false,
  });

  const transparent = new THREE.ShaderMaterial({
    uniforms: sharedUniforms(),
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG_TRANSPARENT,
    side: THREE.DoubleSide,
    depthWrite: false,
    transparent: true,
  });

  void ATLAS_TILES_PER_ROW;

  return {
    opaque,
    transparent,
    updateUniforms(opts) {
      const mats = [opaque, transparent];
      for (const m of mats) {
        m.uniforms.uSkyLevel.value = opts.skyLevel;
        (m.uniforms.uSkyTint.value as THREE.Color).copy(opts.skyColor);
        (m.uniforms.uFogColor.value as THREE.Color).copy(opts.fogColor);
        (m.uniforms.uSunDir.value as THREE.Vector3).copy(opts.sunDir);
        (m.uniforms.uSunColor.value as THREE.Color).copy(opts.sunColor);
        (m.uniforms.uAmbientColor.value as THREE.Color).copy(opts.ambientColor);
        m.uniforms.uSunset.value = opts.sunsetFactor;
        m.uniforms.uFogNear.value = opts.fogNear;
        m.uniforms.uFogFar.value = opts.fogFar;
        m.uniforms.uFogDensity.value = opts.fogDensity;
        m.uniforms.uUnderwater.value = opts.underwater ? 1.0 : 0.0;
        m.uniforms.uTime.value = opts.time;
        m.uniforms.uFancyLeaves.value = opts.fancyLeaves ? 1.0 : 0.0;
        m.uniforms.uShaders.value = opts.shadersEnabled ? 1.0 : 0.0;
      }
    },
  };
}

function getBlockGloss(id: number): number {
  switch (id) {
    case BlockId.DIAMOND_BLOCK:
    case BlockId.DIAMOND_ORE:
    case BlockId.ICE:
    case BlockId.GLASS:
      return 0.85;
    case BlockId.GOLD_BLOCK:
    case BlockId.GOLD_ORE:
    case BlockId.IRON_BLOCK:
    case BlockId.IRON_ORE:
      return 0.65;
    case BlockId.OBSIDIAN:
    case BlockId.WATER:
      return 0.55;
    default:
      return 0.0;
  }
}

export interface BuiltChunkGeometries {
  opaque: THREE.BufferGeometry | null;
  transparent: THREE.BufferGeometry | null;
}

export function buildChunkMesh(
  chunk: Chunk,
  world: MeshWorldReader,
  tileUV: (tile: number) => TileUV,
  fancyLeaves: boolean,
): BuiltChunkGeometries {
  const opaqueBuf = makeBuffers();
  const transBuf = makeBuffers();
  const baseX = chunk.cx * CHUNK_SIZE;
  const baseZ = chunk.cz * CHUNK_SIZE;

  const isOccluder = (wx: number, wy: number, wz: number): boolean => isBlockOpaque(world.getBlock(wx, wy, wz));

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const id = chunk.getBlock(lx, y, lz);
        if (id === BlockId.AIR) continue;
        const def = getBlockDef(id);
        const wx = baseX + lx;
        const wz = baseZ + lz;

        if (def.shape === 'cross') {
          emitCrossPlant(opaqueBuf, lx, y, lz, wx, wz, tileUV(def.tiles.side), world);
          continue;
        }
        if (def.shape === 'torch') {
          emitTorch(opaqueBuf, lx, y, lz, tileUV(def.tiles.side));
          continue;
        }
        if (def.shape === 'cactus') {
          emitBox(opaqueBuf, lx, y, lz, wx, wz, 1 / 16, 0, 1 / 16, 15 / 16, 1, 15 / 16, def.tiles, tileUV, world);
          continue;
        }
        if (def.shape === 'bed') {
          emitBox(opaqueBuf, lx, y, lz, wx, wz, 0.04, 0, 0.04, 0.96, 0.5625, 0.96, def.tiles, tileUV, world);
          continue;
        }
        if (def.shape === 'chest') {
          emitBox(opaqueBuf, lx, y, lz, wx, wz, 1 / 16, 0, 1 / 16, 15 / 16, 14 / 16, 15 / 16, def.tiles, tileUV, world);
          continue;
        }
        if (def.shape === 'slab') {
          emitBox(opaqueBuf, lx, y, lz, wx, wz, 0, 0, 0, 1, 0.5, 1, def.tiles, tileUV, world);
          continue;
        }
        if (def.shape === 'door') {
          const belowId = world.getBlock(wx, y - 1, wz);
          const isUpper = belowId === BlockId.OAK_DOOR_CLOSED || belowId === BlockId.OAK_DOOR_OPEN;
          const doorTiles = isUpper
            ? { ...def.tiles, side: Tile.OAK_DOOR_TOP }
            : def.tiles;
          emitBox(opaqueBuf, lx, y, lz, wx, wz, 0, 0, 13 / 16, 1, 1, 1, doorTiles, tileUV, world);
          continue;
        }
        if (def.shape === 'door_open') {
          const belowId = world.getBlock(wx, y - 1, wz);
          const isUpper = belowId === BlockId.OAK_DOOR_CLOSED || belowId === BlockId.OAK_DOOR_OPEN;
          const doorTiles = isUpper
            ? { ...def.tiles, side: Tile.OAK_DOOR_TOP }
            : def.tiles;
          emitBox(opaqueBuf, lx, y, lz, wx, wz, 0, 0, 0, 3 / 16, 1, 1, doorTiles, tileUV, world);
          continue;
        }
        if (def.shape === 'fence') {
          // Center post
          emitBox(opaqueBuf, lx, y, lz, wx, wz, 6 / 16, 0, 6 / 16, 10 / 16, 1, 10 / 16, def.tiles, tileUV, world);
          // Connect horizontal rails to adjacent fences or solid blocks
          const conn = (ox: number, oz: number) => {
            const nid = world.getBlock(wx + ox, y, wz + oz);
            return nid === BlockId.OAK_FENCE || isBlockOpaque(nid);
          };
          if (conn(1, 0)) emitBox(opaqueBuf, lx, y, lz, wx, wz, 10 / 16, 0.35, 7 / 16, 1, 0.52, 9 / 16, def.tiles, tileUV, world);
          if (conn(-1, 0)) emitBox(opaqueBuf, lx, y, lz, wx, wz, 0, 0.35, 7 / 16, 6 / 16, 0.52, 9 / 16, def.tiles, tileUV, world);
          if (conn(0, 1)) emitBox(opaqueBuf, lx, y, lz, wx, wz, 7 / 16, 0.35, 10 / 16, 9 / 16, 0.52, 1, def.tiles, tileUV, world);
          if (conn(0, -1)) emitBox(opaqueBuf, lx, y, lz, wx, wz, 7 / 16, 0.35, 0, 9 / 16, 0.52, 6 / 16, def.tiles, tileUV, world);
          if (conn(1, 0)) emitBox(opaqueBuf, lx, y, lz, wx, wz, 10 / 16, 0.72, 7 / 16, 1, 0.89, 9 / 16, def.tiles, tileUV, world);
          if (conn(-1, 0)) emitBox(opaqueBuf, lx, y, lz, wx, wz, 0, 0.72, 7 / 16, 6 / 16, 0.89, 9 / 16, def.tiles, tileUV, world);
          if (conn(0, 1)) emitBox(opaqueBuf, lx, y, lz, wx, wz, 7 / 16, 0.72, 10 / 16, 9 / 16, 0.89, 1, def.tiles, tileUV, world);
          if (conn(0, -1)) emitBox(opaqueBuf, lx, y, lz, wx, wz, 7 / 16, 0.72, 0, 9 / 16, 0.89, 6 / 16, def.tiles, tileUV, world);
          continue;
        }
        if (def.shape === 'ladder') {
          emitLadder(opaqueBuf, lx, y, lz, wx, wz, tileUV(def.tiles.side), world);
          continue;
        }

        const isWater = def.shape === 'water';
        const isLava = def.shape === 'lava';
        const isLeaf = id === BlockId.OAK_LEAVES || id === BlockId.SPRUCE_LEAVES;
        const isEmitter = def.lightEmit >= 12 && !isLava;
        const gloss = getBlockGloss(id);
        const targetBuf = def.transparent ? transBuf : opaqueBuf;
        const aboveId = world.getBlock(wx, y + 1, wz);
        const lowerWaterTop = (isWater || isLava) && aboveId !== id;
        const topY = lowerWaterTop ? WATER_TOP_HEIGHT : 1.0;

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = wx + face.dir[0];
          const ny = y + face.dir[1];
          const nz = wz + face.dir[2];
          const neighborId = world.getBlock(nx, ny, nz);

          if (ny < 0) continue;
          if (isWater || isLava) {
            if (neighborId === id) continue;
            if (f !== 0 && isBlockOpaque(neighborId)) continue;
          } else if (def.transparent) {
            if (neighborId === id) continue;
            if (isBlockOpaque(neighborId)) continue;
          } else if (isLeaf) {
            if (!fancyLeaves && (neighborId === id || isBlockOpaque(neighborId))) continue;
            if (fancyLeaves && isBlockOpaque(neighborId)) continue;
          } else {
            if (isBlockOpaque(neighborId)) continue;
          }

          const tile =
            face.uvIdx === 'top'
              ? def.tiles.top
              : face.uvIdx === 'bottom'
                ? def.tiles.bottom
                : face.uvIdx === 'front'
                  ? (def.tiles.front ?? def.tiles.side)
                  : def.tiles.side;
          const uv = tileUV(tile);
          const nSky = world.getSkyLight(nx, ny, nz) / 15;
          const nBlk = world.getBlockLight(nx, ny, nz) / 15;

          const baseIdx = targetBuf.positions.length / 3;
          const aoLevels: number[] = [3, 3, 3, 3];
          const uvPairs: ReadonlyArray<[number, number]> = [
            [uv.u0, uv.v1],
            [uv.u1, uv.v1],
            [uv.u1, uv.v0],
            [uv.u0, uv.v0],
          ];

          for (let v = 0; v < 4; v++) {
            const c = face.corners[v];
            const vy = (isWater || isLava) && c[1] === 1 ? topY : c[1];
            targetBuf.positions.push(lx + c[0], y + vy, lz + c[2]);
            targetBuf.normals.push(face.dir[0], face.dir[1], face.dir[2]);
            targetBuf.uvs.push(uvPairs[v][0], uvPairs[v][1]);

            let ao = 3;
            if (!def.transparent && def.lightEmit === 0) {
              const [o1, o2, oc] = face.aoOffsets[v];
              ao = vertexAO(
                isOccluder(wx + o1[0], y + o1[1], wz + o1[2]),
                isOccluder(wx + o2[0], y + o2[1], wz + o2[2]),
                isOccluder(wx + oc[0], y + oc[1], wz + oc[2]),
              );
            }
            aoLevels[v] = ao;
            targetBuf.aoShade.push(def.lightEmit > 0 ? 1.0 : AO_CURVE[ao] * face.shade);
            targetBuf.light.push(
              def.lightEmit > 0 ? 1.0 : nSky,
              def.lightEmit > 0 ? def.lightEmit / 15 : nBlk,
            );
            const animFlag = isLava ? 5.0 : isEmitter ? 4.0 : isWater && c[1] === 1 && lowerWaterTop ? 3.0 : isLeaf ? 2.0 : 0.0;
            targetBuf.flags.push(animFlag, gloss);
          }

          if (aoLevels[0] + aoLevels[2] > aoLevels[1] + aoLevels[3]) {
            targetBuf.indices.push(baseIdx + 1, baseIdx + 2, baseIdx + 3, baseIdx + 1, baseIdx + 3, baseIdx + 0);
          } else {
            targetBuf.indices.push(baseIdx + 0, baseIdx + 1, baseIdx + 2, baseIdx + 0, baseIdx + 2, baseIdx + 3);
          }
        }
      }
    }
  }

  return {
    opaque: buildBufferGeometry(opaqueBuf),
    transparent: buildBufferGeometry(transBuf),
  };
}

function emitCrossPlant(
  buf: GeoBuffers,
  lx: number,
  y: number,
  lz: number,
  wx: number,
  wz: number,
  uv: TileUV,
  world: MeshWorldReader,
): void {
  const sky = world.getSkyLight(wx, y, wz) / 15;
  const blk = world.getBlockLight(wx, y, wz) / 15;
  const pad = 0.14;
  const quads: Array<[[number, number, number], [number, number, number], [number, number, number], [number, number, number]]> = [
    [[pad, 0, pad], [1 - pad, 0, 1 - pad], [1 - pad, 0.92, 1 - pad], [pad, 0.92, pad]],
    [[1 - pad, 0, 1 - pad], [pad, 0, pad], [pad, 0.92, pad], [1 - pad, 0.92, 1 - pad]],
    [[1 - pad, 0, pad], [pad, 0, 1 - pad], [pad, 0.92, 1 - pad], [1 - pad, 0.92, pad]],
    [[pad, 0, 1 - pad], [1 - pad, 0, pad], [1 - pad, 0.92, pad], [pad, 0.92, 1 - pad]],
  ];
  const uvPairs: ReadonlyArray<[number, number]> = [[uv.u0, uv.v1], [uv.u1, uv.v1], [uv.u1, uv.v0], [uv.u0, uv.v0]];
  for (const q of quads) {
    const base = buf.positions.length / 3;
    for (let v = 0; v < 4; v++) {
      buf.positions.push(lx + q[v][0], y + q[v][1], lz + q[v][2]);
      buf.normals.push(0, 1, 0);
      buf.uvs.push(uvPairs[v][0], uvPairs[v][1]);
      buf.aoShade.push(v >= 2 ? 1.0 : 0.78);
      buf.light.push(sky, blk);
      // Only sway upper vertices so roots stay planted firmly on the dirt!
      buf.flags.push(v >= 2 ? 1.0 : 0.0, 0.0);
    }
    buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function emitTorch(buf: GeoBuffers, lx: number, y: number, lz: number, uv: TileUV): void {
  const x0 = 7 / 16, x1 = 9 / 16, z0 = 7 / 16, z1 = 9 / 16, y1 = 10 / 16;
  const vMid = uv.v0 + (uv.v1 - uv.v0) * 0.25;
  const vTop = uv.v0 + (uv.v1 - uv.v0) * 0.14;
  const uLeft = uv.u0 + (uv.u1 - uv.u0) * (7 / 16);
  const uRight = uv.u0 + (uv.u1 - uv.u0) * (9 / 16);
  const sides: Array<{
    n: [number, number, number];
    pts: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]];
    uvs: [[number, number], [number, number], [number, number], [number, number]];
  }> = [
    { n: [0, 0, 1], pts: [[x0, 0, z1], [x1, 0, z1], [x1, y1, z1], [x0, y1, z1]], uvs: [[uLeft, uv.v1], [uRight, uv.v1], [uRight, vTop], [uLeft, vTop]] },
    { n: [0, 0, -1], pts: [[x1, 0, z0], [x0, 0, z0], [x0, y1, z0], [x1, y1, z0]], uvs: [[uLeft, uv.v1], [uRight, uv.v1], [uRight, vTop], [uLeft, vTop]] },
    { n: [1, 0, 0], pts: [[x1, 0, z1], [x1, 0, z0], [x1, y1, z0], [x1, y1, z1]], uvs: [[uLeft, uv.v1], [uRight, uv.v1], [uRight, vTop], [uLeft, vTop]] },
    { n: [-1, 0, 0], pts: [[x0, 0, z0], [x0, 0, z1], [x0, y1, z1], [x0, y1, z0]], uvs: [[uLeft, uv.v1], [uRight, uv.v1], [uRight, vTop], [uLeft, vTop]] },
    { n: [0, 1, 0], pts: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], uvs: [[uLeft, vMid], [uRight, vMid], [uRight, vTop], [uLeft, vTop]] },
  ];
  for (const s of sides) {
    const base = buf.positions.length / 3;
    for (let v = 0; v < 4; v++) {
      buf.positions.push(lx + s.pts[v][0], y + s.pts[v][1], lz + s.pts[v][2]);
      buf.normals.push(s.n[0], s.n[1], s.n[2]);
      buf.uvs.push(s.uvs[v][0], s.uvs[v][1]);
      buf.aoShade.push(1.0);
      buf.light.push(1.0, 14 / 15);
      buf.flags.push(v >= 2 || s.n[1] === 1 ? 4.0 : 0.0, 0.0);
    }
    buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function emitLadder(
  buf: GeoBuffers,
  lx: number,
  y: number,
  lz: number,
  wx: number,
  wz: number,
  uv: TileUV,
  world: MeshWorldReader,
): void {
  const sky = world.getSkyLight(wx, y, wz) / 15;
  const blk = world.getBlockLight(wx, y, wz) / 15;
  const uvPairs: ReadonlyArray<[number, number]> = [[uv.u0, uv.v1], [uv.u1, uv.v1], [uv.u1, uv.v0], [uv.u0, uv.v0]];
  // Attach flat to whichever adjacent side is solid (default -Z wall)
  let pts: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]];
  let n: [number, number, number];
  if (isBlockOpaque(world.getBlock(wx, y, wz - 1))) {
    pts = [[0, 0, 0.06], [1, 0, 0.06], [1, 1, 0.06], [0, 1, 0.06]]; n = [0, 0, 1];
  } else if (isBlockOpaque(world.getBlock(wx, y, wz + 1))) {
    pts = [[1, 0, 0.94], [0, 0, 0.94], [0, 1, 0.94], [1, 1, 0.94]]; n = [0, 0, -1];
  } else if (isBlockOpaque(world.getBlock(wx - 1, y, wz))) {
    pts = [[0.06, 0, 1], [0.06, 0, 0], [0.06, 1, 0], [0.06, 1, 1]]; n = [1, 0, 0];
  } else {
    pts = [[0.94, 0, 0], [0.94, 0, 1], [0.94, 1, 1], [0.94, 1, 0]]; n = [-1, 0, 0];
  }
  const base = buf.positions.length / 3;
  for (let v = 0; v < 4; v++) {
    buf.positions.push(lx + pts[v][0], y + pts[v][1], lz + pts[v][2]);
    buf.normals.push(n[0], n[1], n[2]);
    buf.uvs.push(uvPairs[v][0], uvPairs[v][1]);
    buf.aoShade.push(0.92);
    buf.light.push(sky, blk);
    buf.flags.push(0.0, 0.0);
  }
  buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function emitBox(
  buf: GeoBuffers,
  lx: number,
  y: number,
  lz: number,
  wx: number,
  wz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  tiles: { top: number; bottom: number; side: number; front?: number },
  tileUV: (tile: number) => TileUV,
  world: MeshWorldReader,
): void {
  const sky = world.getSkyLight(wx, y, wz) / 15;
  const blk = world.getBlockLight(wx, y, wz) / 15;
  const boxFaces: Array<{ n: [number, number, number]; tile: number; shade: number; pts: number[][] }> = [
    { n: [0, 1, 0], tile: tiles.top, shade: FACE_SHADE.TOP, pts: [[minX, maxY, maxZ], [maxX, maxY, maxZ], [maxX, maxY, minZ], [minX, maxY, minZ]] },
    { n: [0, -1, 0], tile: tiles.bottom, shade: FACE_SHADE.BOTTOM, pts: [[minX, minY, minZ], [maxX, minY, minZ], [maxX, minY, maxZ], [minX, minY, maxZ]] },
    { n: [1, 0, 0], tile: tiles.side, shade: FACE_SHADE.X, pts: [[maxX, minY, maxZ], [maxX, minY, minZ], [maxX, maxY, minZ], [maxX, maxY, maxZ]] },
    { n: [-1, 0, 0], tile: tiles.side, shade: FACE_SHADE.X, pts: [[minX, minY, minZ], [minX, minY, maxZ], [minX, maxY, maxZ], [minX, maxY, minZ]] },
    { n: [0, 0, 1], tile: tiles.front ?? tiles.side, shade: FACE_SHADE.Z, pts: [[minX, minY, maxZ], [maxX, minY, maxZ], [maxX, maxY, maxZ], [minX, maxY, maxZ]] },
    { n: [0, 0, -1], tile: tiles.side, shade: FACE_SHADE.Z, pts: [[maxX, minY, minZ], [minX, minY, minZ], [minX, maxY, minZ], [maxX, maxY, minZ]] },
  ];
  for (const bf of boxFaces) {
    const uv = tileUV(bf.tile);
    const uvs: ReadonlyArray<[number, number]> = [[uv.u0, uv.v1], [uv.u1, uv.v1], [uv.u1, uv.v0], [uv.u0, uv.v0]];
    const base = buf.positions.length / 3;
    for (let v = 0; v < 4; v++) {
      buf.positions.push(lx + bf.pts[v][0], y + bf.pts[v][1], lz + bf.pts[v][2]);
      buf.normals.push(bf.n[0], bf.n[1], bf.n[2]);
      buf.uvs.push(uvs[v][0], uvs[v][1]);
      buf.aoShade.push(bf.shade);
      buf.light.push(sky, blk);
      buf.flags.push(0.0, 0.0);
    }
    buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}
