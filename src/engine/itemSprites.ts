import { ItemId } from '../blocks/items';

type Palette = Record<string, string>;

function drawGrid(ctx: CanvasRenderingContext2D, rows: readonly string[], palette: Palette): void {
  ctx.clearRect(0, 0, 16, 16);
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const col = palette[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Authentic 16x16 Minecraft-inspired pixel art matrices (tinted dark outlines)
// ---------------------------------------------------------------------------

const INGOT_GRID = [
  '................',
  '................',
  '................',
  '.......ooooo....',
  '.....ooowhhoo...',
  '...ooowhhmmmmo..',
  '..oowhhmmmmddo..',
  '..owhmmmmddddo..',
  '.oommmmddddddo..',
  '.ommmddddddooo..',
  '.oodddddddoo....',
  '..ooodddooo.....',
  '.....oooo.......',
  '................',
  '................',
  '................',
] as const;

const HELMET_GRID = [
  '................',
  '................',
  '.....oooooo.....',
  '...oowhhhhhoo...',
  '..owhhmmmmmmmo..',
  '..ohmmmmmddddo..',
  '.oommmddddddooo.',
  '.ommmddoooodddo.',
  '.ommdo......odo.',
  '.ommdo......odo.',
  '.ooddo......odo.',
  '..ooo........oo.',
  '................',
  '................',
  '................',
  '................',
] as const;

const CHESTPLATE_GRID = [
  '................',
  '..oooo....oooo..',
  '.owhho....owhho.',
  '.owhhooooowhhmo.',
  'oowhhmmmmmmhhmoo',
  'owhhmmmmmmmmmdmo',
  'ohmmddmmmmddmmdo',
  '.ooodmmmmmmddoo.',
  '...oommmmmmddo..',
  '...oommmmddddo..',
  '...ommmmdddddo..',
  '...ommmmdddddo..',
  '...oodddddddoo..',
  '....ooodddooo...',
  '................',
  '................',
] as const;

const LEGGINGS_GRID = [
  '................',
  '................',
  '...oooooooooo...',
  '..owhhhhhhhhmo..',
  '..omdddddddddo..',
  '..owhmmmmmmddo..',
  '..ohmmmoommmmo..',
  '..ohmdo..omddo..',
  '..ohmdo..omddo..',
  '..omddo..odddo..',
  '..omddo..odddo..',
  '..omddo..odddo..',
  '..ooddo..oddoo..',
  '...ooo....ooo...',
  '................',
  '................',
] as const;

// Unmistakable pair of boots: tall cuffs + outward-pointing curved toes + dark soles
const BOOTS_GRID = [
  '................',
  '................',
  '................',
  '................',
  '..oooo....oooo..',
  '..owho....ohwo..',
  '..omdo....odmo..',
  '..ohdo....odho..',
  '.owhdo....odhwo.',
  'owhmdo....odmhwo',
  'ommmmo....ommmmo',
  'osssso....osssso',
  'oooooo....oooooo',
  '................',
  '................',
  '................',
] as const;

// Diagonal juicy oval steak (looks NOTHING like a square block!)
const STEAK_GRID = [
  '................',
  '................',
  '........oooo....',
  '......oommmmo...',
  '.....omhwwwwmo..',
  '....omhmmmffmmo.',
  '...ommmmhmmmmdo.',
  '..omhmmmhffmddo.',
  '..ommmfmmmmdo...',
  '.omhmmmmmdddo...',
  '.ommmdddddoo....',
  '..odddddooo.....',
  '...ooooo........',
  '................',
  '................',
  '................',
] as const;

// Bone-in curved chop (porkchop & mutton)
const CHOP_GRID = [
  '................',
  '................',
  '........ooooo...',
  '......oofbbffo..',
  '....oofbmmmffbo.',
  '...ofbmmmhhmmbo.',
  '..ofbmmhhmmmdbo.',
  '..ofbmmmmmmddoo.',
  '.ofbmmddddfboo..',
  '.ofbddddddbo....',
  '..ooffbbbbbo....',
  '....oooooo......',
  '................',
  '................',
  '................',
  '................',
] as const;

// Plump angled drumstick with pale bone handle sticking bottom-left
const DRUMSTICK_GRID = [
  '................',
  '................',
  '.......ooooo....',
  '......owwhhmo...',
  '.....owhhmmmmo..',
  '.....ohmmmmddo..',
  '.....ommmmdddo..',
  '.....oommdddoo..',
  '....obbooooo....',
  '...obko.........',
  '.oobko..........',
  '.okbko..........',
  '.okko...........',
  '..oo............',
  '................',
  '................',
] as const;

const APPLE_GRID = [
  '................',
  '........oo......',
  '.......osooo....',
  '.......oslggo...',
  '....ooosogggo...',
  '...owhhsshhho...',
  '..owhhmmmmmmmo..',
  '..ohmmmmmddddo..',
  '..ommmmmmddddo..',
  '..ommmmmmddddo..',
  '..oommmmddddoo..',
  '...oommddddoo...',
  '....oooddooo....',
  '......oooo......',
  '................',
  '................',
] as const;

const BREAD_GRID = [
  '................',
  '................',
  '................',
  '................',
  '.....oooooo.....',
  '...oowhhhhhoo...',
  '..owhdmhhdmhmo..',
  '.owhmdmhhmdmhmo.',
  '.ommmddmmddmmmo.',
  '.oommmmmmmmmddo.',
  '..oodddddddddo..',
  '...oooooooooo...',
  '................',
  '................',
  '................',
  '................',
] as const;

const ROTTEN_FLESH_GRID = [
  '................',
  '................',
  '.....ooooo......',
  '...oomgmmmo.....',
  '..ommmrmmrmoo...',
  '..omrrmmrrrmo...',
  '...omrggrmmmmo..',
  '...ogggmmrmmro..',
  '....ommmmrrddo..',
  '....odddgddoo...',
  '.....oooodoo....',
  '.......ooo......',
  '................',
  '................',
  '................',
  '................',
] as const;

const DIAMOND_GRID = [
  '................',
  '................',
  '......oooo......',
  '....oowhhhoo....',
  '...owwwhhhhmo...',
  '..owwhhmmmmdmo..',
  '..owhmmmmmmddo..',
  '..ohmmmmmmdddo..',
  '..ohmmmmmddddo..',
  '...ommmmddddo...',
  '....ommmdddo....',
  '.....ooddoo.....',
  '......oooo......',
  '................',
  '................',
  '................',
] as const;

const LUMP_GRID = [
  '................',
  '................',
  '......ooo.......',
  '....oohhmmo.....',
  '...ohmmmmddo....',
  '..oommmdddddo...',
  '..ommmddmdddo...',
  '..omddddmmddo...',
  '...oddddddddo...',
  '...oodddddoo....',
  '.....ooooo......',
  '................',
  '................',
  '................',
  '................',
  '................',
] as const;

const DUST_GRID = [
  '................',
  '................',
  '.......o........',
  '......oho...o...',
  '....o.omo..hmo..',
  '...hmo.o..oomo..',
  '...oo.oohooo....',
  '.....oowhhoo..o.',
  '....oowhhmmmo.o.',
  '...owhhmmddddo..',
  '..oommmddddddoo.',
  '..oodddddddddoo.',
  '...ooooooooooo..',
  '................',
  '................',
  '................',
] as const;

const LEATHER_GRID = [
  '................',
  '................',
  '..ooo......ooo..',
  '.owhhooooohhhmo.',
  '.owhhhmmmmhhhmo.',
  '..ohmmmmmmmmddo.',
  '...ommmmmmmddo..',
  '...ohmmmmmdddo..',
  '...ommmmmmdddo..',
  '..owhmmmmmdmddo.',
  '.owhhmmmddmmddo.',
  '.oommdooooodddo.',
  '..ooo......ooo..',
  '................',
  '................',
  '................',
] as const;

const BONE_GRID = [
  '................',
  '..........ooo...',
  '.........owwho..',
  '.........owhho..',
  '........owwwo...',
  '.......owhho....',
  '......owhho.....',
  '.....owhho......',
  '....owhho.......',
  '..oowhwo........',
  '.owhwho.........',
  '.owwwo..........',
  '..ooo...........',
  '................',
  '................',
  '................',
] as const;

const STRING_GRID = [
  '................',
  '.......oooo.....',
  '.....oowwwwo....',
  '....owwo..owwo..',
  '...owo..oo..owo.',
  '...owo.owwo.owo.',
  '....owwwoowoowo.',
  '.....ooo..owwo..',
  '....owwwo.owwo..',
  '...owwo..owwo...',
  '...owo..owwo....',
  '....owwwwooo....',
  '.....oooo.......',
  '................',
  '................',
  '................',
] as const;

const ARROW_GRID = [
  '................',
  '...........oooo.',
  '..........oohwo.',
  '..........owhdo.',
  '.........oooddo.',
  '........obboo...',
  '.......obbo.....',
  '......obbo......',
  '.....obbo.......',
  '..ooobbo........',
  '.ofwwooo........',
  '.owwofwo........',
  '.oo.owwo........',
  '.....oo.........',
  '................',
  '................',
] as const;

const WHEAT_GRID = [
  '................',
  '.......o...o....',
  '...o..owo.owo...',
  '..owo.oho.oho...',
  '..oho.omo.omo...',
  '..omo.owo.owo...',
  '...oooohoomoo...',
  '...oowhmomhoo...',
  '....ooomomoo....',
  '.....obbbbo.....',
  '....oodddooo....',
  '...obmo..ombo...',
  '..obmo....ombo..',
  '..ooo......ooo..',
  '................',
  '................',
] as const;

const SEEDS_GRID = [
  '................',
  '................',
  '................',
  '.....oo.........',
  '....ohmo...oo...',
  '....omdo..ohmo..',
  '.....oo...omdo..',
  '..oo.......oo...',
  '.ohmo...oo......',
  '.omdo..ohmo..o..',
  '..oo...omdo.hmo.',
  '........oo..mdo.',
  '.............o..',
  '................',
  '................',
  '................',
] as const;

const FLINT_GRID = [
  '................',
  '................',
  '.......ooo......',
  '......owhmo.....',
  '.....owhmdmo....',
  '....ohmmdddo....',
  '...owhmdddddo...',
  '...ommmdddddo...',
  '..oommddddddo...',
  '..omddddddddo...',
  '..oodddddddoo...',
  '...ooooooooo....',
  '................',
  '................',
  '................',
  '................',
] as const;

const FLINT_AND_STEEL_GRID = [
  '................',
  '................',
  '..........ooo...',
  '.........owhho..',
  '........owhmdo..',
  '........ommdoo..',
  '......ff.omdo...',
  '.....fyyf.omdo..',
  '..oo.ffyy.omdo..',
  '.okko.ooommdo...',
  '.okddkoohddo....',
  '.okdddddooo.....',
  '..ookddoo.......',
  '....ooo.........',
  '................',
  '................',
] as const;

const BOW_GRID = [
  '................',
  '........ooo.....',
  '......oowhso....',
  '.....owhmoso....',
  '....owhmo.so....',
  '...owhmo..so....',
  '...ohmo...so....',
  '...ohmo...so....',
  '...ohmo...so....',
  '...owhmo..so....',
  '....owhmo.so....',
  '.....owhmoso....',
  '......oowhso....',
  '........ooo.....',
  '................',
  '................',
] as const;

const STICK_GRID = [
  '................',
  '............oo..',
  '...........owo..',
  '..........ohmo..',
  '.........ohmo...',
  '........ohmo....',
  '.......ohmo.....',
  '......ohmo......',
  '.....ohmo.......',
  '....ohmo........',
  '...ohmo.........',
  '..odmo..........',
  '..ooo...........',
  '................',
  '................',
  '................',
] as const;

const BUCKET_GRID = [
  '................',
  '.....oooooo.....',
  '...oo......oo...',
  '..o..oooooo..o..',
  '..oowllllllwoo..',
  '..oomllllllmdo..',
  '..oowhllllhmdo..',
  '...owhmmmmmddo..',
  '...owhmmmmmddo..',
  '...oommmmmdddo..',
  '....ommmmdddo...',
  '....ommmmdddo...',
  '.....oodddoo....',
  '......ooooo.....',
  '................',
  '................',
] as const;

const PICKAXE_GRID = [
  '................',
  '.....oooooo.....',
  '...oowhhhhhoo...',
  '...oommmmmhhmo..',
  '.....oooodohho..',
  '........osoooho.',
  '.......oso..hmo.',
  '......oso...odo.',
  '.....oso....odo.',
  '....oso......oo.',
  '...oso..........',
  '..oso...........',
  '.odso...........',
  '.ooo............',
  '................',
  '................',
] as const;

const AXE_GRID = [
  '................',
  '.......ooooo....',
  '......owhhmmo...',
  '.....owhhmmmmo..',
  '.....ohmmmmdoo..',
  '......ohmmso....',
  '.......osooo....',
  '......oso.......',
  '.....oso........',
  '....oso.........',
  '...oso..........',
  '..oso...........',
  '.odso...........',
  '.ooo............',
  '................',
  '................',
] as const;

const SHOVEL_GRID = [
  '................',
  '..........oooo..',
  '.........owhho..',
  '........owhhmo..',
  '........ohmmmo..',
  '........omdddo..',
  '.......osoo.....',
  '......oso.......',
  '.....oso........',
  '....oso.........',
  '...oso..........',
  '..oso...........',
  '.odso...........',
  '.ooo............',
  '................',
  '................',
] as const;

const SWORD_GRID = [
  '................',
  '............ooo.',
  '...........owho.',
  '..........owhdo.',
  '.........owhdo..',
  '........owhdo...',
  '..oo...owhdo....',
  '..ogo.owhdo.....',
  '...ogowhdo......',
  '...ooggdo.......',
  '..osoggdo.......',
  '.oso..ogo.......',
  'odo....oo.......',
  'ooo.............',
  '................',
  '................',
] as const;

const HOE_GRID = [
  '................',
  '.....ooooooo....',
  '....owhhhhhmo...',
  '....ommmmdddo...',
  '.....oooodoso...',
  '........osooo...',
  '.......oso......',
  '......oso.......',
  '.....oso........',
  '....oso.........',
  '...oso..........',
  '..oso...........',
  '.odso...........',
  '.ooo............',
  '................',
  '................',
] as const;

const IRON_PAL: Palette = { o: '#252930', d: '#7a8391', m: '#b9c2cf', h: '#dce3ed', w: '#ffffff', s: '#7a5228', g: '#5a3a1c' };
const GOLD_PAL: Palette = { o: '#5c4106', d: '#b88612', m: '#e8b923', h: '#fae061', w: '#fff9b8' };
const DIA_PAL: Palette = { o: '#0e4c4c', d: '#1c9691', m: '#2dd4cc', h: '#7ef7f0', w: '#e0fffe', s: '#7a5228', g: '#3d2814' };
const WOOD_PAL: Palette = { o: '#3d2612', d: '#6e4926', m: '#9e6f3d', h: '#c4935a', w: '#dfb176', s: '#6e4926', g: '#4c3218' };
const STONE_PAL: Palette = { o: '#2c2d30', d: '#666970', m: '#8e929b', h: '#b4b8c2', w: '#d7dae2', s: '#7a5228', g: '#54371c' };

/**
 * Paint a crisp 16x16 Minecraft-inspired pixel-art icon for any non-block ItemId.
 * Returns true if the item was drawn, false if unknown.
 */
export function paintItemSprite(ctx: CanvasRenderingContext2D, id: number): boolean {
  switch (id) {
    case ItemId.STICK:
      drawGrid(ctx, STICK_GRID, { o: '#331e0d', d: '#5c3b1c', m: '#85582e', h: '#ad7842', w: '#c9945a' });
      return true;
    case ItemId.COAL:
      drawGrid(ctx, LUMP_GRID, { o: '#0e0e10', d: '#1e1f24', m: '#34363d', h: '#52555e' });
      return true;
    case ItemId.CHARCOAL:
      drawGrid(ctx, LUMP_GRID, { o: '#1b1410', d: '#2f241e', m: '#4a3a30', h: '#6b5546' });
      return true;
    case ItemId.IRON_INGOT:
      drawGrid(ctx, INGOT_GRID, IRON_PAL);
      return true;
    case ItemId.GOLD_INGOT:
      drawGrid(ctx, INGOT_GRID, GOLD_PAL);
      return true;
    case ItemId.DIAMOND:
      drawGrid(ctx, DIAMOND_GRID, DIA_PAL);
      return true;
    case ItemId.REDSTONE_DUST:
      drawGrid(ctx, DUST_GRID, { o: '#520a0a', d: '#9c1414', m: '#db2424', h: '#ff5252', w: '#ffbaba' });
      return true;
    case ItemId.GUNPOWDER:
      drawGrid(ctx, DUST_GRID, { o: '#1c1c1e', d: '#3d3e42', m: '#63656b', h: '#8b8e96', w: '#b4b7bf' });
      return true;
    case ItemId.BONE_MEAL:
      drawGrid(ctx, DUST_GRID, { o: '#6f737a', d: '#b6bbc2', m: '#dcdfe3', h: '#f0f2f5', w: '#ffffff' });
      return true;
    case ItemId.APPLE:
      drawGrid(ctx, APPLE_GRID, { o: '#401111', s: '#5e3c1b', l: '#2c6e22', g: '#55b03e', d: '#9c1919', m: '#db2a2a', h: '#f55656', w: '#ffd1d1' });
      return true;
    case ItemId.BREAD:
      drawGrid(ctx, BREAD_GRID, { o: '#4f2f0d', d: '#966122', m: '#c48635', h: '#e6b156', w: '#fae08f' });
      return true;
    case ItemId.RAW_BEEF:
      drawGrid(ctx, STEAK_GRID, { o: '#4a1212', d: '#8c2222', m: '#cf3838', h: '#eb6363', f: '#f2e4e4', w: '#ffffff' });
      return true;
    case ItemId.COOKED_STEAK:
      drawGrid(ctx, STEAK_GRID, { o: '#2b1308', d: '#542a16', m: '#874829', h: '#b3663d', f: '#d99e73', w: '#ebd0b7' });
      return true;
    case ItemId.RAW_PORKCHOP:
      drawGrid(ctx, CHOP_GRID, { o: '#662b30', f: '#f7dadc', b: '#f2eee6', d: '#c96770', m: '#eb969d', h: '#f5bcc1' });
      return true;
    case ItemId.COOKED_PORKCHOP:
      drawGrid(ctx, CHOP_GRID, { o: '#422410', f: '#d6a46e', b: '#f0e9dc', d: '#7a4522', m: '#a86939', h: '#c98852' });
      return true;
    case ItemId.RAW_MUTTON:
      drawGrid(ctx, CHOP_GRID, { o: '#4f1b1b', f: '#edd4d4', b: '#f2eee6', d: '#a63838', m: '#cc5252', h: '#e68383' });
      return true;
    case ItemId.COOKED_MUTTON:
      drawGrid(ctx, CHOP_GRID, { o: '#36190c', f: '#ba8964', b: '#f0e9dc', d: '#66341c', m: '#8c4c2d', h: '#b06b46' });
      return true;
    case ItemId.RAW_CHICKEN:
      drawGrid(ctx, DRUMSTICK_GRID, { o: '#5c3c36', d: '#d49a90', m: '#edb8ae', h: '#fad6cf', w: '#fff0ed', b: '#f2ede4', k: '#d6cec0' });
      return true;
    case ItemId.COOKED_CHICKEN:
      drawGrid(ctx, DRUMSTICK_GRID, { o: '#47250c', d: '#94521c', m: '#c77a32', h: '#e8a451', w: '#ffd182', b: '#f2ede4', k: '#d6cec0' });
      return true;
    case ItemId.ROTTEN_FLESH:
      drawGrid(ctx, ROTTEN_FLESH_GRID, { o: '#2b1f14', d: '#572820', m: '#874133', r: '#a6503c', g: '#5a7836' });
      return true;
    case ItemId.LEATHER:
      drawGrid(ctx, LEATHER_GRID, { o: '#3d1e0c', d: '#7a3f1e', m: '#a65c2e', h: '#c97e48', w: '#e09d67' });
      return true;
    case ItemId.BONE:
      drawGrid(ctx, BONE_GRID, { o: '#615d52', h: '#d9d3c3', w: '#f7f4ec' });
      return true;
    case ItemId.STRING:
      drawGrid(ctx, STRING_GRID, { o: '#62666e', w: '#f2f4f7' });
      return true;
    case ItemId.ARROW:
      drawGrid(ctx, ARROW_GRID, { o: '#262930', h: '#d4dce6', w: '#ffffff', d: '#7e8694', b: '#8f5e32', f: '#e8e4da' });
      return true;
    case ItemId.WHEAT:
      drawGrid(ctx, WHEAT_GRID, { o: '#523b0c', d: '#9e741c', m: '#cfa028', h: '#e8c243', w: '#fae275', b: '#78501c' });
      return true;
    case ItemId.SEEDS:
      drawGrid(ctx, SEEDS_GRID, { o: '#264718', d: '#4f8a2f', m: '#75b846', h: '#a5db70' });
      return true;
    case ItemId.FLINT:
      drawGrid(ctx, FLINT_GRID, { o: '#121214', d: '#2c2c33', m: '#4c4c57', h: '#737382', w: '#9ea0ad' });
      return true;
    case ItemId.FLINT_AND_STEEL:
      drawGrid(ctx, FLINT_AND_STEEL_GRID, { o: '#1c1d21', d: '#7d8491', m: '#c2c9d4', h: '#e6ebf2', w: '#ffffff', k: '#36363d', f: '#ff7315', y: '#ffe04d' });
      return true;
    case ItemId.BOW:
      drawGrid(ctx, BOW_GRID, { o: '#361f0e', m: '#7a4d24', h: '#a66e38', w: '#c98f52', s: '#eceef2' });
      return true;
    case ItemId.BUCKET_EMPTY:
      drawGrid(ctx, BUCKET_GRID, { o: '#2a2e36', d: '#757d8a', m: '#b5bdc9', h: '#dce2eb', w: '#ffffff', l: '#4e535c' });
      return true;
    case ItemId.BUCKET_WATER:
      drawGrid(ctx, BUCKET_GRID, { o: '#2a2e36', d: '#757d8a', m: '#b5bdc9', h: '#dce2eb', w: '#94d5ff', l: '#2b7de9' });
      return true;
    case ItemId.BUCKET_LAVA:
      drawGrid(ctx, BUCKET_GRID, { o: '#2a2e36', d: '#757d8a', m: '#b5bdc9', h: '#ffe04d', w: '#fff59c', l: '#f56214' });
      return true;

    // Armor sets — distinct silhouettes with tinted outlines
    case ItemId.IRON_HELMET: drawGrid(ctx, HELMET_GRID, IRON_PAL); return true;
    case ItemId.IRON_CHESTPLATE: drawGrid(ctx, CHESTPLATE_GRID, IRON_PAL); return true;
    case ItemId.IRON_LEGGINGS: drawGrid(ctx, LEGGINGS_GRID, IRON_PAL); return true;
    case ItemId.IRON_BOOTS: drawGrid(ctx, BOOTS_GRID, { ...IRON_PAL, s: '#4c525c' }); return true;
    case ItemId.DIAMOND_HELMET: drawGrid(ctx, HELMET_GRID, DIA_PAL); return true;
    case ItemId.DIAMOND_CHESTPLATE: drawGrid(ctx, CHESTPLATE_GRID, DIA_PAL); return true;
    case ItemId.DIAMOND_LEGGINGS: drawGrid(ctx, LEGGINGS_GRID, DIA_PAL); return true;
    case ItemId.DIAMOND_BOOTS: drawGrid(ctx, BOOTS_GRID, { ...DIA_PAL, s: '#11635f' }); return true;

    // Tools
    case ItemId.WOOD_PICKAXE: drawGrid(ctx, PICKAXE_GRID, WOOD_PAL); return true;
    case ItemId.WOOD_AXE: drawGrid(ctx, AXE_GRID, WOOD_PAL); return true;
    case ItemId.WOOD_SHOVEL: drawGrid(ctx, SHOVEL_GRID, WOOD_PAL); return true;
    case ItemId.WOOD_SWORD: drawGrid(ctx, SWORD_GRID, WOOD_PAL); return true;
    case ItemId.WOOD_HOE: drawGrid(ctx, HOE_GRID, WOOD_PAL); return true;
    case ItemId.STONE_PICKAXE: drawGrid(ctx, PICKAXE_GRID, STONE_PAL); return true;
    case ItemId.STONE_AXE: drawGrid(ctx, AXE_GRID, STONE_PAL); return true;
    case ItemId.STONE_SHOVEL: drawGrid(ctx, SHOVEL_GRID, STONE_PAL); return true;
    case ItemId.STONE_SWORD: drawGrid(ctx, SWORD_GRID, STONE_PAL); return true;
    case ItemId.IRON_PICKAXE: drawGrid(ctx, PICKAXE_GRID, IRON_PAL); return true;
    case ItemId.IRON_AXE: drawGrid(ctx, AXE_GRID, IRON_PAL); return true;
    case ItemId.IRON_SHOVEL: drawGrid(ctx, SHOVEL_GRID, IRON_PAL); return true;
    case ItemId.IRON_SWORD: drawGrid(ctx, SWORD_GRID, IRON_PAL); return true;
    case ItemId.IRON_HOE: drawGrid(ctx, HOE_GRID, IRON_PAL); return true;
    case ItemId.DIAMOND_PICKAXE: drawGrid(ctx, PICKAXE_GRID, DIA_PAL); return true;
    case ItemId.DIAMOND_AXE: drawGrid(ctx, AXE_GRID, DIA_PAL); return true;
    case ItemId.DIAMOND_SHOVEL: drawGrid(ctx, SHOVEL_GRID, DIA_PAL); return true;
    case ItemId.DIAMOND_SWORD: drawGrid(ctx, SWORD_GRID, DIA_PAL); return true;

    default:
      return false;
  }
}
