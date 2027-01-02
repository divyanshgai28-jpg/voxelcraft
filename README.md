# VoxelCraft (v5.2 — Complete Edition)

A full-featured, memory-lean Minecraft-style voxel sandbox game built with **TypeScript (strict) + Vite + Three.js (WebGL2)** and packaged as an offline **Android APK via Capacitor**.

- **Live Web Demo (GitHub Pages):** https://divyanshgai28-jpg.github.io/voxelcraft/
- **Direct Android APK Download (v5.2.0):** https://github.com/divyanshgai28-jpg/voxelcraft/releases/download/v5.2.0/VoxelCraft-debug.apk

## What's New in v5.2
- **Hand-Crafted 16×16 Pixel-Art Item Icons (`itemSprites.ts`):** Replaced all flat rectangle icons with crisp, tinted-outline Minecraft-style sprites for **Iron & Gold Ingots**, **Helmets, Chestplates, Leggings & Boots** (tall cuffs, outward toes & soles!), **Cooked Steak, Raw Beef, Porkchops, Mutton, Chicken Drumsticks, Rotten Flesh**, **Diamond, Coal, Charcoal, Redstone, Gunpowder, Bone Meal, Flint, Flint & Steel**, **Bow, Arrows, Wheat, Seeds, Leather, Bone, String, Buckets**, and **all Tools**.
- **Authentic Minecraft-Style Crafting & Inventory GUI:** Classic beveled stone-gray GUI (`#c6c6c6`) with `#8b8b8b` inset slots, **vertical 4-slot Armor column** with ghost silhouettes + **pixel Player Avatar**, **Recipe Book** with **`All` / `Can Craft`** tabs that **auto-fill the exact `2×2` / `3×3` crafting pattern** and show red ghost hints + missing ingredient counts (`owned/needed`), **`Clear` & `Craft Max`** buttons, right-click single-item return, live **Item Inspector Banner** on every Inventory/Crafting/Chest/Furnace/Creative screen, **Furnace Flame & Progress Arrow**, and fixed a stacked DOM overlay bug on re-render.

## What's New in v5.1
- **Rebuilt Pixel Heart, Hunger, Armor & Oxygen Bars:** Replaced malformed SVG paths with pixel-exact symmetric 9×9 Minecraft-style SVGs, immediate rendering on HUD mount, hurt shake/flash + heal glow animations, instant frame-accurate damage flushing, sanitized vital clamping on world load, realistic food/regen tuning, and fixed `3.5+` block fall damage.
- **Custom Offline Theme Font (`Pixelify Sans`, SIL OFL-1.1):** Bundled locally (`400` & `700` `.woff2`, zero CDN requests) across the entire UI, buttons, modals, hotbar, title logo, and F3 readout.
- **Visual Craftsmanship & Clean HUD:** Split double-half **Oak Doors** (windowed cutout top half + paneled bottom half with hinges & waist-height brass doorknob), upgraded **Grass**, **Dirt**, **Stone**, **Cobblestone**, **Oak Planks**, **Chest**, and **Crafting Table** pixel textures, dark charcoal block selection outline, half-texel atlas UV inset (`0.5 / ATLAS_SIZE`), crisp inline SVG HUD icons, minimap `N` badge, and a sleek collapsible top-left **Sky** popover (uncluttering mobile gameplay!).

## What's New in v5.0
- **Combat & Hostiles Overhaul:** **Creepers** (sneak, hiss, swell, flash & explode into real craters, drop Gunpowder), **Skeletons** (bow & arcing bone arrows, drop Bones & Arrows), **Zombies**, **critical jump-hits** (`1.5×` damage + gold sparks + crunch SFX), **Bow & Arrows** for ranged play, **contact blob shadows** under every mob, and **Iron / Diamond Armor sets** with a live Armor Shield bar (up to 80% damage mitigation).
- **Live TNT, Lava & Obsidian:** Ignitable **TNT** (`Flint & Steel` or tap/right-click) with swelling white fuse, chain reactions, blast craters, screen shake, and boom audio; underground glowing **Lava pools** (`Y = 4..9`) with shader pulse; **Iron Buckets** to scoop/pour Water & Lava (**Water + Lava → Obsidian** with steam fizz!).
- **Persistent Chests, Authentic 3D Shapes & Building:** Real 27-slot persistent **Chests** (IndexedDB v2), working double-half **Oak Doors**, wall-mounted climbable **Ladders**, connecting **Oak Fences**, half-height **Oak & Cobble Slabs** (with `0.5` physics collisions!), and low-profile **Cozy Bed**.
- **Farming, Saplings & Landmarks:** **Hoes**, dry/hydrated **Farmland**, 3-stage **Wheat**, **Bone Meal** instant growth, natural **Sapling → Oak Tree** growth, **Watchtower Ruins** (ladders, torches, loot chest), **Desert Sandstone Shrines** (gold block + loot chest), and a fully stocked **Upgraded Starter Cabin**!
- **Progression, Radar & Rich Audio:** Glowing magnetizing **XP Orbs** + **Level Bar**, **13 Advancements / Goals** with celebratory popups, live top-right **Pixel Minimap Radar** (biomes, Bed pin, animal/hostile dots, heading arrow), **procedural rain ambience** + 11 new foley SFX, and Settings for **FOV (`60–100°`)**, **View Bobbing**, **Minimap**, and **3D Clouds**.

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
