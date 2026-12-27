# VoxelCraft (v4.0)

A Minecraft-style voxel sandbox game built with **TypeScript (strict) + Vite + Three.js (WebGL2)** and packaged as an offline **Android APK via Capacitor**, tuned for mobile phones and tablets (e.g. **Samsung Galaxy Tab S10 FE**).

- **Live Web Demo (GitHub Pages):** https://divyanshgai28-jpg.github.io/voxelcraft/
- **Direct Android APK Download (v4.0.0):** https://github.com/divyanshgai28-jpg/voxelcraft/releases/download/v4.0.0/VoxelCraft-debug.apk

## What's New in v4.0
- **Memory & VRAM Optimizations (Mobile-First):**
  - Chunk index buffers automatically use `Uint16BufferAttribute` whenever `vertCount <= 65,535` (cutting GPU index-buffer VRAM by 50%).
  - Shared global `BoxGeometry` / `MeshLambertMaterial` pools for **mobs**, **particles** (recycled free-list capped at 72 active), **held arm/item cards**, and **dropped items** — zero per-entity GPU leaks.
  - Cross-chunk `pendingBlocks` pruning (`prunePendingOutside`) bounds RAM while exploring far from spawn.
  - Touch-device defaults tuned to `4`-chunk render distance (slider `2..8`), `1.25×` balanced pixel ratio cap, and `2` chunks/frame streaming budget.
  - Live **F3 GPU/RAM diagnostics** (`Geo / Tex / JS Heap MB`) and full `dispose()` cleanup.
- **New Gameplay & Polish:**
  - **Cows** (brown/white spotted, horned) that drop **Raw Beef** → smelt in the Furnace into **Cooked Steak** (`+9` hunger).
  - **Cozy Bed** inside the starter cabin (also craftable at a 3×3 Crafting Table with 3 White Wool + 3 Oak Planks): sleep at dusk/night to skip to dawn, restore health, and persist your respawn point.
  - **Dynamic Rain weather** (`Clear` / `Rain: ON` toggle) with falling streaks, overcast sky/fog dimming, and hidden daytime pollen.
  - **Water splashes**, **sprint dust puffs**, **held-item camera look sway**, top-center **Compass (`N/NE/E/...`)**, and **low-HP pulse / low-hunger shake** vital bar alerts.

## Core Features
- **Decoupled Two-Loop Engine:** 20 TPS fixed logic clock (furnaces, hunger, oxygen, day/night, drops) + 60 Hz fixed physics (`dt <= 0.05s`) + WebGL2 rendering.
- **Terrain & Lighting:** Ridged-multifractal alpine mountains (snow up to `Y=116+`), cheese + spaghetti 3D caves, dedicated 3D ore channels (Coal, Iron, Gold, Redstone, Diamond), dual-channel BFS skylight + flickering torchlight, Rayleigh/Mie GLSL sky dome, waving foliage, and Fresnel water (`Shaders: ON/OFF` + `Dawn`/`Day`/`Golden`/`Night`).
- **Survival & Controls:** Killable Sheep, Pigs, Chickens, Cows, and hostile Night Zombies; interactive `2×2`/`3×3` crafting grids + one-tap Recipe Book; Furnace smelting; `100dvh` responsive SVG Hearts/Drumsticks/Bubbles; `pointerId` multi-touch controls + WASD/PointerLock fallback; delta-only IndexedDB multi-world saves with JSON export/import.
- **Android Shell:** Hardware-accelerated WebView, immersive fullscreen, `FLAG_KEEP_SCREEN_ON`, `sensorLandscape`, Back button handling, custom isometric grass-block launcher icon & splash screen.

## Building Locally
```bash
npm install
npm run build
npm run test:core
npx cap sync android
cd android && ./gradlew assembleDebug
```
APKs are also compiled automatically in GitHub Actions (`.github/workflows/build-apk.yml`) on tagged releases (`v*`).
