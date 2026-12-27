# Deep Technical Analysis of Minecraft & GitHub-Connected Android APK Spec (for Google Antigravity)

> **Purpose:** Part 1 breaks down *how real Minecraft actually works under the hood* (including the subtle "petty" systems that separate a janky clone from a real voxel engine). Part 2 turns that analysis into an **APK-first specification** ready to paste into **Google Antigravity**, wired directly to **GitHub Actions** so every push compiles a downloadable `.apk` for your Samsung Galaxy Tab S10 FE.

---

## PART 1: Deep Technical Analysis of Real Minecraft

### 1. The Two-Loop Architecture (20 TPS Logic vs. 60+ FPS Rendering)
Real Minecraft decouples **game simulation** from **frame rendering**:
- **Fixed Logic Tick (`20 TPS` = 50 ms per tick):** Furnaces smelt, hunger drains, grass spreads, dropped items despawn, daylight advances, and block updates happen on a deterministic tick clock.
- **Physics & Render Loop (`60 FPS` fixed-step + interpolation):** Player movement, camera look, and particle motion run at 60 Hz (with `dt` clamped to `<= 0.05s`) so camera rotation and movement feel silky smooth on a 90 Hz / 60 Hz tablet screen even if a chunk finishes meshing in the background.

### 2. Why Voxel Engines Lag (and How Minecraft Solves It)
A single `16 × 128 × 16` chunk contains **32,768 blocks**. At render distance `6` (`13 × 13 = 169` chunks), that is **5.5 million blocks**.
- **Naive approach (fails instantly):** Creating a Three.js `Mesh` per block = 5.5 million draw calls = 1 FPS and instant tablet crash.
- **Real Minecraft approach:**
  1. **Flat Typed Arrays:** One `Uint8Array(32768)` per chunk for block IDs + one `Uint8Array(32768)` for packed 4-bit skylight / 4-bit blocklight (only 64 KB RAM per chunk).
  2. **Hidden Face Culling:** Over 90% of blocks are completely buried underground. Only emit a quad when the neighboring voxel is transparent or air.
  3. **One Draw Call per Chunk Pass:** Combine all visible opaque faces in a chunk into **1 `BufferGeometry`** (and all transparent water/glass faces into a 2nd `BufferGeometry`). 169 chunks = ~250 draw calls total instead of 5.5 million.
  4. **Chunk-Priority Queue:** Spread terrain generation and meshing across frames (max 2–3 chunks/frame) sorted nearest-first, while **player edits bypass the queue** and rebuild on the exact same frame.

### 3. The "Petty" Details That Make It Actually Feel Like Minecraft
Most AI-built Minecraft clones look and feel off because they skip these 10 small engineering details:

| Petty Detail | What breaks if skipped | How real Minecraft does it |
| --- | --- | --- |
| **Per-Vertex Ambient Occlusion + Diagonal Flip** | Flat, plastic-looking blocks; ugly jagged triangles in corners. | Sample 3 neighbor blocks per vertex (`ao = 0..3`), darken corners, and flip the quad's triangle split diagonal whenever `ao0 + ao2 > ao1 + ao3`. |
| **Texture Atlas UV Inset** | Hairline colored lines shimmering between blocks at a distance. | Inset every quad's UVs by `~0.25px / atlasSize` with `NearestFilter` and `generateMipmaps = false`. |
| **Negative Modulo Coordinate Math** | Holes, crashes, or wrong blocks placed when walking past `X < 0` or `Z < 0`. | Always use `Math.floor(w / 16)` and `((Math.floor(w) % 16) + 16) % 16`. |
| **Chunk-Border Neighbor Rebuilds** | Breaking a block at `x=0` or `x=15` leaves an invisible void into the earth. | Flag the adjacent chunk dirty immediately whenever an edit touches `lx ∈ {0, 15}` or `lz ∈ {0, 15}`. |
| **Separate-Axis AABB Collision** | Snagging on flat ground seams or clipping through corners. | Resolve **Y**, then **X**, then **Z** separately with a tiny `0.0001` epsilon. |
| **Sneak Edge-Clamping** | Impossible to bridge across ravines or build high roofs safely. | While `sneaking && onGround`, cancel horizontal movement if the hitbox would lose all ground support. |
| **Anti-Suffocation Block Placement** | Player places a block inside their own legs and gets stuck/teleported. | Reject placement if the target block's `1×1×1` box intersects the player's `0.6 × 1.8 × 0.6` hitbox. |
| **DDA Voxel Raycasting** | Slow FPS and inaccurate face normals from triangle raycasting. | Step exact integer voxel grid boundaries (Amanatides & Woo algorithm) out to `4.5–5.0` blocks. |
| **Water Height & Underwater Fog** | Water looks like solid blue concrete blocks; surface disappears from below. | Lower top face of open water to `0.875`, render `DoubleSide` with `depthWrite: false`, trigger blue `FogExp2` when eye is submerged. |
| **Delta-Only IndexedDB Saves** | Saving full chunks blows up storage and freezes the app. | Save only the world seed + a sparse list of `[localIdx, blockId]` player edits per chunk. |

### 4. Why Capacitor + TypeScript/Three.js WebGL2 Is the Best APK Stack for Antigravity
You have two ways to build an Android APK on GitHub Actions:
- **Pure Native Kotlin + OpenGL ES 3.0:** Requires hand-writing thousands of lines of raw GLSL shaders, matrix math, JNI/bitmap loaders, and custom touch canvases—very fragile for remote AI agents to debug without a local emulator.
- **TypeScript + Vite + Three.js (WebGL2) wrapped in Capacitor Android APK (Recommended):**
  - Uses the Galaxy Tab S10 FE's hardware-accelerated Chromium WebGL2 GPU pipeline at locked 60 FPS.
  - Compiles into a **real, installable offline `.apk`** via standard Gradle (`./gradlew assembleDebug`) inside **GitHub Actions**.
  - Lets Antigravity verify TypeScript builds cleanly with `npm run build` *and* compile the APK automatically on every push.

---

## PART 2: Copy-Paste Master Prompt for Google Antigravity

Save this entire file as `SPEC.md` in your GitHub repository, then give Antigravity this prompt:

```text
Read SPEC.md completely before writing any code.

Your goal is to build a Minecraft-style voxel sandbox game packaged as a real,
installable Android APK built automatically via GitHub Actions whenever code is
pushed to this repository (targeting my Samsung Galaxy Tab S10 FE).

Architecture:
- Core game: TypeScript (strict) + Vite + Three.js (WebGL2) with procedural
  16x16 pixel-art texture atlas and Web Audio API procedural SFX (zero
  external assets, 100% offline).
- Android APK wrapper: Capacitor (`@capacitor/core`, `@capacitor/cli`,
  `@capacitor/android`) configured for immersive fullscreen, hardware
  acceleration, edge-to-edge safe areas, and offline IndexedDB saves.
- CI/CD: Include `.github/workflows/build-apk.yml` from Phase 1 so every push
  automatically builds `app-debug.apk` and uploads it as a downloadable GitHub
  Actions artifact.

Follow every single "petty" detail and anti-bug rule in SPEC.md (negative
modulo, chunk-border neighbor rebuilds, separate-axis AABB collision, sneak
edge-clamping, per-vertex AO + diagonal flip, atlas UV inset, DDA raycasting,
anti-suffocation placement, multi-touch pointerId isolation, and delta-only
IndexedDB saving).

Start with Phase 1 ONLY (including the working Capacitor Android project and
`.github/workflows/build-apk.yml`). Ensure `npm run build` passes with zero
TypeScript errors, verify the Gradle APK workflow syntax, report a concise
checklist of what you built, and wait for my go-ahead before Phase 2.
```

---

## PART 3: Mandatory GitHub-Connected APK Architecture

### 1. Repository Layout
```text
├── src/
│   ├── engine/         # Chunk storage, meshing, AO, lighting, DDA raycaster
│   ├── world/          # Seeded noise, biomes, caves, ores, cross-chunk trees
│   ├── player/         # Fixed-step physics, AABB collision, sneak clamp, vitals
│   ├── controls/       # Multi-touch pointerId joystick/look + desktop PointerLock
│   ├── ui/             # Hotbar, 2x2 & 3x3 crafting, furnace, pause, F3 debug
│   ├── audio/          # Procedural Web Audio synthesizer
│   └── storage/        # IndexedDB delta-only world manager + JSON export/import
├── android/            # Generated Capacitor Android project (committed or synced in CI)
├── capacitor.config.ts
├── vite.config.ts      # Must use `base: './'` so Android WebView loads assets offline
├── package.json
└── .github/
    └── workflows/
        └── build-apk.yml
```

### 2. Required Capacitor & Android Configuration
- **`vite.config.ts`:** Set `base: './'` (absolute `/assets/...` paths break inside Android Capacitor WebViews!).
- **`capacitor.config.ts`:**
  - `appId: 'com.voxelcraft.sandbox'`
  - `appName: 'VoxelCraft'`
  - `webDir: 'dist'`
  - `android: { backgroundColor: '#87CEEB' }`
- **Android Activity & Manifest Polish (for Galaxy Tab S10 FE):**
  - `android:hardwareAccelerated="true"` in `AndroidManifest.xml`.
  - Enable **immersive fullscreen** (hide Android status bar & navigation bar via `WindowInsetsControllerCompat` with `BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE`) so accidental edge swipes don't exit the game.
  - Handle Android hardware/gesture **Back button** via `@capacitor/app` to open/close the Pause menu or Inventory instead of abruptly killing the app.
  - `android:screenOrientation="sensorLandscape"` (optional toggleable portrait support, default landscape for twin-thumb tablet play).
  - Keep screen awake (`FLAG_KEEP_SCREEN_ON`) while playing.

### 3. Mandatory GitHub Actions Workflow (`.github/workflows/build-apk.yml`)
Antigravity must create this workflow in **Phase 1** so every commit produces a downloadable `.apk`:

```yaml
name: Build Android APK

on:
  push:
    branches: [ main ]
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repo
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - name: Setup Java 21
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '21'

      - name: Install dependencies & build web bundle
        run: |
          npm ci
          npm run build

      - name: Sync Capacitor Android project
        run: |
          if [ ! -d "android" ]; then
            npx cap add android
          fi
          npx cap sync android

      - name: Build Debug APK
        run: |
          cd android
          chmod +x gradlew
          ./gradlew assembleDebug

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: voxelcraft-debug-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
          retention-days: 30
```

---

## PART 4: Complete Game Specification (Core + Petty Rules)

### 1. Coordinates, Storage & Chunks
- `CHUNK_SIZE = 16`, `WORLD_HEIGHT = 128`, `SEA_LEVEL = 62`.
- Mandatory negative-safe helpers:
  ```ts
  export const chunkCoord = (w: number): number => Math.floor(w / 16);
  export const localCoord = (w: number): number => ((Math.floor(w) % 16) + 16) % 16;
  ```
- Block array: `Uint8Array(16 * 128 * 16)` indexed by `x + (z << 4) + (y << 8)`.
- Light array: `Uint8Array(16 * 128 * 16)` — high 4 bits skylight (`0..15`), low 4 bits blocklight (`0..15`).
- Unloading chunks outside `renderDistance + 1` **must** call `geometry.dispose()` to prevent tablet WebGL RAM leaks.

### 2. Visuals, Atlas, AO & Lighting
- Procedural `16×16` pixel-art tiles packed into a single power-of-two `<canvas>` atlas (`NearestFilter`, `generateMipmaps = false`, `SRGBColorSpace`, UV inset `0.25 / atlasSize`).
- Hidden-face culling + internal face culling between identical transparent blocks (water-to-water, glass-to-glass).
- **Per-vertex AO (`0..3`)** with **quad diagonal flip** (`ao0 + ao2 > ao1 + ao3`) + directional face shading (`+Y: 1.0`, `±Z: 0.86`, `±X: 0.78`, `-Y: 0.55`).
- Water top face lowered to `0.875`, separate transparent pass (`opacity: 0.68`, `depthWrite: false`, `DoubleSide`), animated UV scroll, blue underwater `FogExp2`.
- Dual-channel BFS skylight & warm-tinted blocklight (torches = `14`, glowstone = `15`) with incremental local re-lighting on edits and a 20-minute day/night cycle (sun, moon, stars, flat pixel clouds, horizon fog).

### 3. Terrain, Biomes, Caves & Cross-Chunk Trees
- Deterministic seeded `Mulberry32` PRNG + 2D/3D Simplex noise.
- Biomes: **Plains**, **Forest**, **Desert** (sandstone, cacti with no adjacent solid blocks), **Mountains** (snow above `Y = 92`).
- 3D cave carving + depth-banded ore veins (Coal, Iron, Gold, Redstone, Diamond) + uneven Bedrock floor (`Y = 0..2`).
- Cross-chunk trees must **never** clip at chunk borders (use pending cross-chunk block queue or 3×3 heightmap check).

### 4. Physics, Controls & Interaction
- Fixed `1/60s` physics step with `dt = Math.min(rawDt, 0.05)`.
- Hitbox `0.6 × 1.8 × 0.6`, eye height `1.62` (standing) / `1.27` (smoothly lerped sneak).
- Separate-axis AABB collision (**Y → X → Z**), **sneak edge-clamping**, `0.10s` coyote time, `0.10s` jump buffer, optional touch auto-jump, sprint FOV kick (`75° → 85°`), gentle head bob, camera pitch clamp `[-89.5°, +89.5°]`, guaranteed safe dry-land spawn.
- **Multi-touch (`pointerId` isolated):** Left virtual joystick (push rim to sprint), right screen drag to look, quick tap (`< 180ms`, `< 10px` move) to Place/Interact, hold (`> 220ms`) to Break with circular progress ring, translucent Jump (double-tap Fly in Creative), Sneak toggle, Fly Down, 9-slot Hotbar, and `•••` Inventory button. Full desktop keyboard + mouse PointerLock fallback.
- **DDA Voxel Raycaster:** Anti-z-fighting `1.003` selection wireframe, `0..9` crack overlay stages, **anti-suffocation placement check**, `0.15s` Creative break cooldown, `0.20s` hold-to-place bridge cooldown, 3D breaking particles, procedural Web Audio SFX.

### 5. Survival, Crafting, Furnace & Persistence
- 9-slot hotbar + 27-slot inventory, `2×2` & `3×3` crafting with **one-tap touch recipe book**, background-ticking **Furnace**, tool tiers & durability, spinning/merging/magnetizing dropped items, Health (`20`), Hunger (`20`), fall & cactus damage, Creative catalog & flight.
- **IndexedDB delta-only auto-save** every 30s + immediately on `visibilitychange` / `pagehide` / Android app pause, plus multi-world manager with JSON export/import.

---

## PART 5: 6-Phase Antigravity Build Plan

1. **Phase 1 — APK Pipeline + Voxel Engine Core:** Vite (`base: './'`) + TypeScript + Three.js + Capacitor Android + `.github/workflows/build-apk.yml`, procedural atlas with UV inset, negative-safe chunk math, 2D terrain + water, hidden-face culling, per-vertex AO + diagonal flip, chunk queue + disposal, F3 FPS overlay. *(Verify first APK builds & launches on Tab S10 FE!)*
2. **Phase 2 — Physics & Multi-Touch Tablet Controls:** Separate-axis AABB, sneak edge-clamp, coyote time, jump buffer, swimming, safe spawn, `pointerId`-isolated joystick/look/buttons, immersive fullscreen + Back-button pause handling.
3. **Phase 3 — DDA Raycasting, Breaking, Placing & Audio:** DDA traversal, selection wireframe, crack stages `0..9`, anti-suffocation check, boundary neighbor chunk rebuilds, particles, procedural Web Audio SFX.
4. **Phase 4 — Lighting, Day/Night, Caves & Biomes:** Dual-channel BFS skylight/blocklight, warm torch glow, 3D caves, ores, cross-chunk trees, 4 biomes, sky/sun/moon/stars/clouds.
5. **Phase 5 — Inventory, Crafting, Furnace & Survival:** Hotbar, 27-slot inventory, touch recipe book, `2×2`/`3×3` crafting, working Furnace, dropped items, Health/Hunger/damage, Creative mode.
6. **Phase 6 — IndexedDB Saves & Tablet Polish:** Multi-world delta-only IndexedDB persistence, auto-save on app pause, JSON backup/restore, settings menu (render distance, sensitivity, auto-jump, Fancy/Fast leaves, pixel ratio cap, volume).
