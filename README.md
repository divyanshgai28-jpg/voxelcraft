# VoxelCraft

A Minecraft-style voxel sandbox game built with **TypeScript (strict) + Vite + Three.js (WebGL2)** and packaged as an offline **Android APK via Capacitor**, targeting tablets such as the **Samsung Galaxy Tab S10 FE**.

## Features Implemented
- **Decoupled Two-Loop Architecture:** 20 TPS fixed logic clock (furnaces, hunger, regen, day/night cycle, dropped items) + 60 Hz fixed physics loop (`dt <= 0.05s`) + smooth WebGL2 rendering.
- **Chunk Engine & Petty Voxel Details:**
  - Flat typed arrays (`Uint8Array(32768)` blocks + packed 4-bit skylight / 4-bit blocklight).
  - Hidden-face culling + internal transparent face culling (water-to-water, glass-to-glass, ice-to-ice).
  - **Per-vertex Ambient Occlusion (`0..3`)** with **quad diagonal flip** (`ao0 + ao2 > ao1 + ao3`) and directional face shading (`+Y: 1.0`, `±Z: 0.86`, `±X: 0.78`, `-Y: 0.55`).
  - Procedural `16×16` pixel-art texture atlas (`256×256`, `NearestFilter`, `generateMipmaps = false`, `0.25 / atlasSize` UV inset).
  - Negative-safe chunk coordinate helpers (`Math.floor(w / 16)` and `((Math.floor(w) % 16) + 16) % 16`).
  - Immediate same-frame player edit rebuilds with chunk-border neighbor dirtying (`lx/lz ∈ {0, 15}`).
  - Priority-sorted chunk streaming queue with explicit `geometry.dispose()` outside `renderDistance + 1`.
- **Lighting, Sky & World Generation:**
  - Dual-channel BFS skylight + warm-tinted blocklight (torches `14`, glowstone `15`, lit furnaces `13`, redstone ore `5`) with live shader day/night scaling.
  - 20-minute day/night cycle with sun, moon, twinkling stars, flat pixel clouds, horizon fog, and blue underwater `FogExp2`.
  - Deterministic seeded `Mulberry32` + 2D/3D Simplex noise with **4 biomes** (Plains, Forest, Desert, Mountains with snow ≥ Y=92), 3D caves, depth-banded ores, uneven bedrock (`Y=0..2`), cacti, and cross-chunk tree queue.
- **Physics & Controls:**
  - Separate-axis AABB collision (**Y → X → Z** with `0.0001` epsilon), **sneak edge-clamping**, `0.10s` coyote time, `0.10s` jump buffer, auto-jump, swimming buoyancy, sprint FOV kick (`75° → 85°`), Creative flight.
  - Multi-touch `pointerId`-isolated virtual joystick (push rim to sprint), right-side drag look, quick tap place/interact, hold-to-break with circular progress ring, plus full desktop WASD + PointerLock fallback.
- **Survival, Crafting, Furnace & Persistence:**
  - 9-slot hotbar + 27-slot backpack, `2×2` & `3×3` crafting with one-tap touch recipe book, tool tiers & durability, background-ticking Furnace, spinning/merging/magnetizing dropped items, Health & Hunger, fall & cactus damage, Creative catalog.
  - Delta-only IndexedDB auto-save every 30s and on `visibilitychange` / `pagehide` / Android pause, plus multi-world manager with JSON export/import.
- **Android APK Polish:**
  - Hardware-accelerated WebView, immersive fullscreen (`BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE`), `FLAG_KEEP_SCREEN_ON`, `sensorLandscape`, hardware Back button pause handling, custom voxel grass-block launcher icon.

## Building Locally
```bash
npm install
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```
The compiled APK is output at `android/app/build/outputs/apk/debug/app-debug.apk`.
