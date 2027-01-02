import { CREATIVE_CATALOG, getItemDef } from '../blocks/items';
import { HudSnapshot, VoxelCraftGame } from '../game/game';
import { addItemToInventory, canCraftRecipe, countItem } from '../game/inventory';
import { ACHIEVEMENTS } from '../game/achievements';
import { CraftingRecipe, RECIPES, SMELTING_RECIPES, getRecipeIngredients, matchCraftingGrid } from '../game/recipes';
import { ChestState, FurnaceState, GameMode, GameSettings, InventorySlot, UIMode, WorldMetadata } from '../types';

const GRASS_EMBLEM_SVG = `
<svg class="vc-emblem" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
  <polygon points="16,2 30,9 16,16 2,9" fill="#6fb94f"/>
  <polygon points="16,2 23,5.5 16,9 9,5.5" fill="#82cc60"/>
  <polygon points="2,9 16,16 16,30 2,23" fill="#8a603e"/>
  <polygon points="2,9 16,16 16,20 12,18 10,20 6,17 2,14" fill="#5da642"/>
  <polygon points="30,9 16,16 16,30 30,23" fill="#6f4b2f"/>
  <polygon points="30,9 16,16 16,20 20,18 22,19 26,16 30,14" fill="#498732"/>
</svg>`;

const SUN_ICON_SVG = `<svg class="ui-ico" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="4" y="4" width="4" height="4" fill="#ffe056"/>
  <rect x="5" y="1" width="2" height="2" fill="#ffe056"/>
  <rect x="5" y="9" width="2" height="2" fill="#ffe056"/>
  <rect x="1" y="5" width="2" height="2" fill="#ffe056"/>
  <rect x="9" y="5" width="2" height="2" fill="#ffe056"/>
  <rect x="2" y="2" width="1" height="1" fill="#ffb830"/>
  <rect x="9" y="2" width="1" height="1" fill="#ffb830"/>
  <rect x="2" y="9" width="1" height="1" fill="#ffb830"/>
  <rect x="9" y="9" width="1" height="1" fill="#ffb830"/>
</svg>`;

const TROPHY_ICON_SVG = `<svg class="ui-ico" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="3" y="1" width="6" height="5" fill="#ffd94a"/>
  <rect x="4" y="2" width="2" height="2" fill="#fff4a8"/>
  <rect x="1" y="2" width="2" height="2" fill="#e5a824"/>
  <rect x="9" y="2" width="2" height="2" fill="#e5a824"/>
  <rect x="4" y="6" width="4" height="2" fill="#e5a824"/>
  <rect x="5" y="8" width="2" height="2" fill="#b87d14"/>
  <rect x="3" y="10" width="6" height="1" fill="#ffd94a"/>
</svg>`;

const PAUSE_ICON_SVG = `<svg class="ui-ico" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="2" y="2" width="3" height="8" fill="#ffffff"/>
  <rect x="7" y="2" width="3" height="8" fill="#ffffff"/>
</svg>`;

const heartSvg = (state: 'full' | 'half' | 'empty'): string => {
  const bg = '#161013';
  const sock = '#2c2024';
  const L = state === 'empty' ? sock : '#eb2d2d';
  const R = state === 'full' ? '#eb2d2d' : sock;
  const Ld = state === 'empty' ? sock : '#b01414';
  const Rd = state === 'full' ? '#b01414' : sock;
  const Lh = state === 'empty' ? sock : '#ff6b6b';
  const Rh = state === 'full' ? '#f54242' : sock;
  const shine = state === 'empty' ? sock : '#ffd1d1';
  return `<svg class="vital-svg" viewBox="0 0 9 9" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="2" y="0" width="2" height="1" fill="${bg}"/>
    <rect x="5" y="0" width="2" height="1" fill="${bg}"/>
    <rect x="1" y="1" width="1" height="1" fill="${bg}"/>
    <rect x="4" y="1" width="1" height="1" fill="${bg}"/>
    <rect x="7" y="1" width="1" height="1" fill="${bg}"/>
    <rect x="0" y="2" width="1" height="3" fill="${bg}"/>
    <rect x="8" y="2" width="1" height="3" fill="${bg}"/>
    <rect x="1" y="5" width="1" height="1" fill="${bg}"/>
    <rect x="7" y="5" width="1" height="1" fill="${bg}"/>
    <rect x="2" y="6" width="1" height="1" fill="${bg}"/>
    <rect x="6" y="6" width="1" height="1" fill="${bg}"/>
    <rect x="3" y="7" width="1" height="1" fill="${bg}"/>
    <rect x="5" y="7" width="1" height="1" fill="${bg}"/>
    <rect x="4" y="8" width="1" height="1" fill="${bg}"/>
    <rect x="2" y="1" width="2" height="1" fill="${Lh}"/>
    <rect x="5" y="1" width="2" height="1" fill="${Rh}"/>
    <rect x="1" y="2" width="4" height="1" fill="${L}"/>
    <rect x="5" y="2" width="3" height="1" fill="${R}"/>
    <rect x="2" y="2" width="1" height="1" fill="${shine}"/>
    <rect x="1" y="3" width="4" height="1" fill="${L}"/>
    <rect x="5" y="3" width="3" height="1" fill="${R}"/>
    <rect x="1" y="4" width="4" height="1" fill="${Ld}"/>
    <rect x="5" y="4" width="3" height="1" fill="${Rd}"/>
    <rect x="2" y="5" width="3" height="1" fill="${Ld}"/>
    <rect x="5" y="5" width="2" height="1" fill="${Rd}"/>
    <rect x="3" y="6" width="2" height="1" fill="${Ld}"/>
    <rect x="5" y="6" width="1" height="1" fill="${Rd}"/>
    <rect x="4" y="7" width="1" height="1" fill="${Ld}"/>
  </svg>`;
};

const foodSvg = (state: 'full' | 'half' | 'empty'): string => {
  const bg = '#18110d';
  const sock = '#2c221d';
  const meat = state === 'full' ? '#cf6c26' : state === 'half' ? '#a65018' : sock;
  const hi = state === 'full' ? '#f5a852' : state === 'half' ? '#cc7c34' : sock;
  const dk = state === 'full' ? '#8c3c12' : state === 'half' ? '#6c2c0a' : sock;
  const bone = state === 'empty' ? '#4a433e' : '#eee7da';
  const tip = state === 'empty' ? '#3a3430' : '#cfc5b4';
  return `<svg class="vital-svg" viewBox="0 0 9 9" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="4" y="0" width="3" height="1" fill="${bg}"/>
    <rect x="3" y="1" width="1" height="1" fill="${bg}"/>
    <rect x="7" y="1" width="1" height="1" fill="${bg}"/>
    <rect x="2" y="2" width="1" height="3" fill="${bg}"/>
    <rect x="8" y="2" width="1" height="3" fill="${bg}"/>
    <rect x="3" y="5" width="4" height="1" fill="${bg}"/>
    <rect x="1" y="5" width="2" height="2" fill="${bg}"/>
    <rect x="0" y="6" width="2" height="3" fill="${bg}"/>
    <rect x="2" y="7" width="2" height="2" fill="${bg}"/>
    <rect x="4" y="1" width="3" height="1" fill="${hi}"/>
    <rect x="3" y="2" width="5" height="1" fill="${meat}"/>
    <rect x="4" y="2" width="2" height="1" fill="${hi}"/>
    <rect x="3" y="3" width="5" height="1" fill="${meat}"/>
    <rect x="3" y="4" width="4" height="1" fill="${dk}"/>
    <rect x="2" y="5" width="1" height="1" fill="${bone}"/>
    <rect x="1" y="6" width="2" height="1" fill="${bone}"/>
    <rect x="1" y="7" width="1" height="1" fill="${tip}"/>
  </svg>`;
};

const bubbleSvg = (full: boolean): string =>
  `<svg class="vital-svg" viewBox="0 0 9 9" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="2" y="0" width="5" height="1" fill="${full ? '#1b4f7a' : '#263442'}"/>
    <rect x="1" y="1" width="1" height="1" fill="${full ? '#1b4f7a' : '#263442'}"/>
    <rect x="7" y="1" width="1" height="1" fill="${full ? '#1b4f7a' : '#263442'}"/>
    <rect x="0" y="2" width="1" height="5" fill="${full ? '#1b4f7a' : '#263442'}"/>
    <rect x="8" y="2" width="1" height="5" fill="${full ? '#1b4f7a' : '#263442'}"/>
    <rect x="1" y="7" width="1" height="1" fill="${full ? '#1b4f7a' : '#263442'}"/>
    <rect x="7" y="7" width="1" height="1" fill="${full ? '#1b4f7a' : '#263442'}"/>
    <rect x="2" y="8" width="5" height="1" fill="${full ? '#1b4f7a' : '#263442'}"/>
    ${full ? '<rect x="1" y="2" width="7" height="5" fill="#3bb6f0"/><rect x="2" y="1" width="5" height="7" fill="#3bb6f0"/><rect x="2" y="2" width="2" height="2" fill="#e6f9ff"/><rect x="2" y="5" width="5" height="2" fill="#1d85c4"/>' : ''}
  </svg>`;

const armorSvg = (state: 'full' | 'half' | 'empty'): string => {
  const bg = '#131820';
  const sock = '#28303b';
  const L = state === 'empty' ? sock : '#dce4ee';
  const R = state === 'full' ? '#b0bdd0' : sock;
  const hi = state === 'empty' ? sock : '#ffffff';
  return `<svg class="vital-svg" viewBox="0 0 9 9" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="0" y="1" width="3" height="1" fill="${bg}"/>
    <rect x="6" y="1" width="3" height="1" fill="${bg}"/>
    <rect x="3" y="2" width="3" height="1" fill="${bg}"/>
    <rect x="0" y="2" width="1" height="3" fill="${bg}"/>
    <rect x="8" y="2" width="1" height="3" fill="${bg}"/>
    <rect x="1" y="5" width="1" height="3" fill="${bg}"/>
    <rect x="7" y="5" width="1" height="3" fill="${bg}"/>
    <rect x="2" y="8" width="5" height="1" fill="${bg}"/>
    <rect x="1" y="2" width="2" height="2" fill="${L}"/>
    <rect x="1" y="2" width="1" height="1" fill="${hi}"/>
    <rect x="6" y="2" width="2" height="2" fill="${R}"/>
    <rect x="2" y="3" width="3" height="5" fill="${L}"/>
    <rect x="5" y="3" width="2" height="5" fill="${R}"/>
    <rect x="2" y="4" width="1" height="1" fill="${hi}"/>
  </svg>`;
};

const ARMOR_GHOST_SVGS: readonly string[] = [
  // Helmet silhouette
  `<svg class="slot-ghost-svg" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M3 2h6v1h1v5H8V5H4v3H2V3h1V2z" fill="#595959"/></svg>`,
  // Chestplate silhouette
  `<svg class="slot-ghost-svg" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M1 2h3v1h4V2h3v4H9v4H3V6H1V2z" fill="#595959"/></svg>`,
  // Leggings silhouette
  `<svg class="slot-ghost-svg" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M2 2h8v8H7V5H5v5H2V2z" fill="#595959"/></svg>`,
  // Boots silhouette (tall cuffs + outward toes!)
  `<svg class="slot-ghost-svg" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M2 3h3v4h0v2H1V7h1V3zm5 0h3v4h1v2H7V3z" fill="#595959"/></svg>`,
];

const PLAYER_AVATAR_SVG = `<svg class="mc-avatar" viewBox="0 0 16 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="4" y="1" width="8" height="2" fill="#4f331c"/>
  <rect x="4" y="3" width="8" height="5" fill="#d49e72"/>
  <rect x="4" y="3" width="1" height="2" fill="#4f331c"/>
  <rect x="11" y="3" width="1" height="2" fill="#4f331c"/>
  <rect x="5" y="5" width="2" height="1" fill="#ffffff"/>
  <rect x="6" y="5" width="1" height="1" fill="#3a4c9e"/>
  <rect x="9" y="5" width="2" height="1" fill="#ffffff"/>
  <rect x="9" y="5" width="1" height="1" fill="#3a4c9e"/>
  <rect x="7" y="6" width="2" height="1" fill="#9c6b48"/>
  <rect x="4" y="8" width="8" height="8" fill="#2e9ea3"/>
  <rect x="2" y="8" width="2" height="6" fill="#2e9ea3"/>
  <rect x="2" y="13" width="2" height="3" fill="#d49e72"/>
  <rect x="12" y="8" width="2" height="6" fill="#2e9ea3"/>
  <rect x="12" y="13" width="2" height="3" fill="#d49e72"/>
  <rect x="4" y="16" width="4" height="6" fill="#3f4fa8"/>
  <rect x="8" y="16" width="4" height="6" fill="#3f4fa8"/>
  <rect x="4" y="21" width="4" height="2" fill="#4a4a4e"/>
  <rect x="8" y="21" width="4" height="2" fill="#4a4a4e"/>
</svg>`;

const SPLASHES = [
  'Watch out for Creepers!',
  'Now with Bows & TNT!',
  'Hunt, Farm, Craft, Conquer!',
  'Pixel-Crafted & 100% Offline!',
];

export class UIManager {
  private worlds: WorldMetadata[] = [];
  private settings: GameSettings;
  private mode: UIMode = 'title';
  private activeFurnace: FurnaceState | null = null;
  private activeChest: ChestState | null = null;
  private selectedInvSlot: number | null = null;
  private craftGrid: (InventorySlot | null)[] = new Array(9).fill(null);
  private recipeFilter: 'all' | 'craftable' = 'all';
  private ghostRecipe: CraftingRecipe | null = null;
  private inspectorEl: HTMLElement | null = null;
  private inspectLockUntil = 0;
  private recipeBookScroll = 0;
  private splashText = SPLASHES[Math.floor(Math.random() * SPLASHES.length)];
  private skyMenuOpen = false;
  private toastEl: HTMLElement | null = null;
  private toastTimer: number | null = null;

  private f3El: HTMLElement | null = null;
  private hurtEl: HTMLElement | null = null;
  private underwaterEl: HTMLElement | null = null;
  private heartsEl: HTMLElement | null = null;
  private armorEl: HTMLElement | null = null;
  private hungerEl: HTMLElement | null = null;
  private airEl: HTMLElement | null = null;
  private xpFillEl: HTMLElement | null = null;
  private xpLevelEl: HTMLElement | null = null;
  private goalsCountEl: HTMLElement | null = null;
  private creativeChipEl: HTMLElement | null = null;
  private vitalsWrap: HTMLElement | null = null;
  private itemLabelEl: HTMLElement | null = null;
  private targetLabelEl: HTMLElement | null = null;
  private shaderPillEl: HTMLElement | null = null;
  private rainPillEl: HTMLElement | null = null;
  private skyPopoverEl: HTMLElement | null = null;
  private compassEl: HTMLElement | null = null;
  private itemLabelTimer: number | null = null;
  private heartAnimTimer: number | null = null;
  private hotbarSlotEls: HTMLButtonElement[] = [];
  private sneakBtnEl: HTMLElement | null = null;
  private flyDownBtnEl: HTMLElement | null = null;
  private breakRingEl: SVGElement | null = null;
  private breakCircleEl: SVGCircleElement | null = null;
  private timePillEls: Record<string, HTMLButtonElement> = {};
  private lastHotbarKey = '';
  private lastHealth = -1;
  private lastArmor = -1;
  private lastHunger = -1;
  private lastAir = -1;
  private lastSwitchSeq = -1;
  private lastTargetLabel = '';
  private lastMode: GameMode = 'survival';
  private lastDeathReason = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly game: VoxelCraftGame,
  ) {
    this.settings = game.getSettings();
    this.render();
  }

  setWorlds(worlds: WorldMetadata[]): void {
    this.worlds = worlds;
    if (this.mode === 'worlds' || this.mode === 'title') this.render();
  }

  setSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    if (this.f3El) this.f3El.style.display = this.settings.showF3 ? 'block' : 'none';
    if (this.shaderPillEl) {
      this.shaderPillEl.classList.toggle('active', this.settings.shadersEnabled);
      this.shaderPillEl.textContent = this.settings.shadersEnabled ? 'Shaders: ON' : 'Shaders: OFF';
    }
    if (this.mode === 'settings' || this.mode === 'playing') this.render();
  }

  setMode(mode: UIMode): void {
    if ((this.mode === 'inventory' || this.mode === 'crafting_table') && mode !== 'inventory' && mode !== 'crafting_table') {
      const inv = this.game.getInventory();
      for (let i = 0; i < this.craftGrid.length; i++) {
        const s = this.craftGrid[i];
        if (s) {
          addItemToInventory(inv, s.id, s.count);
          this.craftGrid[i] = null;
        }
      }
    }
    this.mode = mode;
    this.selectedInvSlot = null;
    this.ghostRecipe = null;
    this.inspectorEl = null;
    if (mode !== 'furnace') this.activeFurnace = null;
    if (mode !== 'chest') this.activeChest = null;
    this.render();
  }

  openFurnace(state: FurnaceState): void {
    this.activeFurnace = state;
    this.render();
  }

  openChest(state: ChestState): void {
    this.activeChest = state;
    this.render();
  }

  showToast(msg: string): void {
    if (!this.toastEl) {
      this.toastEl = document.createElement('div');
      this.toastEl.className = 'vc-toast';
      document.body.appendChild(this.toastEl);
    }
    this.toastEl.textContent = msg;
    this.toastEl.style.display = 'block';
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      if (this.toastEl) this.toastEl.style.display = 'none';
    }, 2600);
  }

  updateHud(snap: HudSnapshot): void {
    this.lastDeathReason = snap.deathReason;
    if (this.mode === 'furnace' && this.activeFurnace) {
      const f = this.game.getActiveFurnace();
      if (f) {
        const burnBar = this.root.querySelector('#furnace-burn-bar') as HTMLElement | null;
        const cookBar = this.root.querySelector('#furnace-cook-bar') as HTMLElement | null;
        if (burnBar) burnBar.style.width = `${Math.round((f.burnTime / Math.max(1, f.burnTotal)) * 100)}%`;
        if (cookBar) cookBar.style.width = `${Math.round((f.cookTime / 160) * 100)}%`;
      }
      return;
    }
    if (this.mode !== 'playing') return;

    if (this.hurtEl) this.hurtEl.style.opacity = snap.hurtFlash > 0 ? String(Math.min(1, snap.hurtFlash * 2.5)) : '0';
    if (this.underwaterEl) this.underwaterEl.style.opacity = snap.underwater ? '1' : '0';
    if (this.targetLabelEl && snap.targetLabel !== this.lastTargetLabel) {
      this.lastTargetLabel = snap.targetLabel;
      this.targetLabelEl.textContent = snap.targetLabel;
      this.targetLabelEl.style.opacity = snap.targetLabel ? '1' : '0';
    }
    if (this.compassEl) this.compassEl.textContent = snap.compass;
    if (this.rainPillEl) {
      this.rainPillEl.classList.toggle('rain-active', snap.raining);
      this.rainPillEl.textContent = snap.raining ? 'Rain: ON' : 'Clear';
    }
    if (this.goalsCountEl) {
      this.goalsCountEl.textContent = `${snap.goalsUnlocked}/${snap.goalsTotal}`;
    }

    const t = snap.dayTime;
    const activePreset = t < 0.12 ? 'dawn' : t < 0.42 ? 'day' : t < 0.62 ? 'golden' : 'night';
    for (const [key, btn] of Object.entries(this.timePillEls)) {
      btn.classList.toggle('active', key === activePreset);
    }

    if (this.f3El && this.settings.showF3) {
      const hr = Math.floor(((snap.dayTime + 0.25) % 1) * 24);
      const min = Math.floor((((snap.dayTime + 0.25) % 1) * 24 - hr) * 60);
      const clock = `${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      const memStr = snap.heapMB !== null ? ` | Heap: ${snap.heapMB.toFixed(0)}MB` : '';
      this.f3El.innerHTML =
        `<b>VoxelCraft v5.2</b> ${snap.fps} FPS | Chunks: ${snap.chunksLoaded}<br>` +
        `XYZ: ${snap.x.toFixed(1)} / ${snap.y.toFixed(1)} / ${snap.z.toFixed(1)} (${snap.compass})<br>` +
        `Biome: ${snap.biome} | Time: ${clock}${snap.raining ? ' | Rain' : ''}<br>` +
        `Light: Sky ${snap.skyLight} / Blk ${snap.blockLight} | Armor: ${snap.armor} | Lv.${snap.xpLevel}<br>` +
        `GPU Geo: ${snap.gpuGeometries} / Tex: ${snap.gpuTextures}${memStr}`;
    }

    if (this.vitalsWrap) this.vitalsWrap.style.display = snap.mode === 'survival' ? 'flex' : 'none';
    if (this.creativeChipEl) this.creativeChipEl.style.display = snap.mode === 'creative' ? 'inline-block' : 'none';

    if (this.armorEl) {
      const armorInt = Math.max(0, Math.min(20, Math.round(snap.armor)));
      this.armorEl.style.display = snap.mode === 'survival' && armorInt > 0 ? 'flex' : 'none';
      if (armorInt !== this.lastArmor) {
        this.lastArmor = armorInt;
        let html = '';
        for (let i = 0; i < 10; i++) {
          const st = armorInt >= (i + 1) * 2 ? 'full' : armorInt === i * 2 + 1 ? 'half' : 'empty';
          html += armorSvg(st);
        }
        this.armorEl.innerHTML = html;
      }
    }

    if (this.xpFillEl) this.xpFillEl.style.width = `${Math.round(Math.min(1, snap.xpProgress) * 100)}%`;
    if (this.xpLevelEl) this.xpLevelEl.textContent = snap.xpLevel > 0 ? String(snap.xpLevel) : '';

    const hpInt = Number.isFinite(snap.health) ? Math.max(0, Math.min(20, Math.round(snap.health))) : 20;
    if (snap.mode !== this.lastMode || hpInt !== this.lastHealth) {
      const prev = this.lastHealth;
      this.lastHealth = hpInt;
      if (this.heartsEl) {
        this.heartsEl.classList.toggle('low-hp', hpInt > 0 && hpInt <= 6);
        this.heartsEl.title = `${hpInt}/20 HP`;
        this.heartsEl.setAttribute('aria-label', `Health ${hpInt} of 20`);
        let html = '';
        for (let i = 0; i < 10; i++) {
          const st = hpInt >= (i + 1) * 2 ? 'full' : hpInt === i * 2 + 1 ? 'half' : 'empty';
          html += heartSvg(st);
        }
        this.heartsEl.innerHTML = html;
        if (prev >= 0 && hpInt !== prev && snap.mode === this.lastMode) {
          const cls = hpInt < prev ? 'heart-hurt' : 'heart-heal';
          this.heartsEl.classList.remove('heart-hurt', 'heart-heal');
          void this.heartsEl.offsetWidth;
          this.heartsEl.classList.add(cls);
          if (this.heartAnimTimer !== null) window.clearTimeout(this.heartAnimTimer);
          this.heartAnimTimer = window.setTimeout(() => {
            this.heartsEl?.classList.remove('heart-hurt', 'heart-heal');
          }, 360);
        }
      }
    }
    const foodInt = Number.isFinite(snap.hunger) ? Math.max(0, Math.min(20, Math.round(snap.hunger))) : 20;
    if (snap.mode !== this.lastMode || foodInt !== this.lastHunger) {
      this.lastHunger = foodInt;
      if (this.hungerEl) {
        this.hungerEl.classList.toggle('low-food', foodInt <= 6);
        this.hungerEl.title = `${foodInt}/20 Hunger`;
        this.hungerEl.setAttribute('aria-label', `Hunger ${foodInt} of 20`);
        let html = '';
        for (let i = 0; i < 10; i++) {
          const st = foodInt >= (i + 1) * 2 ? 'full' : foodInt === i * 2 + 1 ? 'half' : 'empty';
          html += foodSvg(st);
        }
        this.hungerEl.innerHTML = html;
      }
    }
    if (this.airEl) {
      const showAir = snap.mode === 'survival' && (snap.underwater || snap.air < 20);
      this.airEl.style.display = showAir ? 'flex' : 'none';
      if (showAir && snap.air !== this.lastAir) {
        this.lastAir = snap.air;
        let html = '';
        for (let i = 0; i < 10; i++) html += bubbleSvg(snap.air >= (i + 1) * 2);
        this.airEl.innerHTML = html;
      }
    }
    this.lastMode = snap.mode;

    if (snap.selectedSwitchSeq !== this.lastSwitchSeq) {
      this.lastSwitchSeq = snap.selectedSwitchSeq;
      if (this.itemLabelEl && snap.selectedItemName) {
        this.itemLabelEl.textContent = snap.selectedItemName;
        this.itemLabelEl.classList.add('visible');
        if (this.itemLabelTimer !== null) window.clearTimeout(this.itemLabelTimer);
        this.itemLabelTimer = window.setTimeout(() => {
          this.itemLabelEl?.classList.remove('visible');
        }, 1450);
      }
    }

    const hbKey = snap.selectedHotbar + '|' + snap.inventory.slice(0, 9).map((s) => (s ? `${s.id}:${s.count}:${s.durability ?? ''}` : '')).join(',');
    if (hbKey !== this.lastHotbarKey) {
      this.lastHotbarKey = hbKey;
      for (let i = 0; i < 9; i++) {
        const el = this.hotbarSlotEls[i];
        if (!el) continue;
        el.classList.toggle('selected', i === snap.selectedHotbar);
        this.renderSlotContents(el, snap.inventory[i]);
      }
    }

    if (this.sneakBtnEl) this.sneakBtnEl.classList.toggle('active', snap.sneaking);
    if (this.flyDownBtnEl) this.flyDownBtnEl.style.display = snap.flying ? 'flex' : 'none';

    if (this.breakRingEl && this.breakCircleEl) {
      const showRing = snap.breakRing.active && snap.breakProgress > 0.02;
      this.breakRingEl.style.display = showRing ? 'block' : 'none';
      if (showRing) {
        this.breakRingEl.style.left = `${snap.breakRing.x}px`;
        this.breakRingEl.style.top = `${snap.breakRing.y}px`;
        const circ = 2 * Math.PI * 24;
        this.breakCircleEl.style.strokeDashoffset = String(circ * (1 - Math.min(1, snap.breakProgress)));
      }
    }
  }

  private renderSlotContents(el: HTMLElement, slot: InventorySlot | null): void {
    if (!slot) { el.innerHTML = ''; el.title = 'Empty'; return; }
    const def = getItemDef(slot.id);
    const url = this.game.atlas.iconDataUrl(slot.id);
    let extra = '';
    if (slot.count > 1) extra += `<span class="slot-count">${slot.count}</span>`;
    if (slot.durability !== undefined && def.maxDurability) {
      const pct = Math.max(0, Math.min(100, (slot.durability / def.maxDurability) * 100));
      const color = pct > 50 ? '#5ce64e' : pct > 22 ? '#f5c542' : '#ef4444';
      extra += `<span class="slot-dura"><span style="width:${pct}%;background:${color}"></span></span>`;
    }
    el.innerHTML = `<img src="${url}" alt="${def.name}" />${extra}`;
    el.title = def.name;
  }

  private render(): void {
    this.root.innerHTML = '';
    this.hotbarSlotEls = [];
    this.timePillEls = {};
    this.lastHotbarKey = '';
    this.lastHealth = -1;
    this.lastArmor = -1;
    this.lastHunger = -1;
    this.lastAir = -1;
    this.lastSwitchSeq = -1;

    switch (this.mode) {
      case 'title': this.renderTitle(); break;
      case 'worlds': this.renderWorlds(); break;
      case 'playing': this.renderPlayingHud(); break;
      case 'pause': this.renderPause(); break;
      case 'inventory': this.renderInventory(false); break;
      case 'crafting_table': this.renderInventory(true); break;
      case 'furnace': this.renderFurnace(); break;
      case 'chest': this.renderChest(); break;
      case 'creative': this.renderCreative(); break;
      case 'settings': this.renderSettings(); break;
      case 'goals': this.renderGoals(); break;
      case 'dead': this.renderDead(); break;
    }
  }

  /** Clean, full-bleed app-launcher title screen over the live golden-hour 3D world */
  private renderTitle(): void {
    const screen = document.createElement('div');
    screen.className = 'vc-screen title-screen';
    const hasWorlds = this.worlds.length > 0;
    screen.innerHTML = `
      <div class="vc-hero-block">
        <div class="vc-brand-row">
          ${GRASS_EMBLEM_SVG}
          <h1 class="vc-title-logo">VoxelCraft</h1>
        </div>
        <div class="vc-splash-tagline">${this.splashText}</div>
      </div>

      <div class="vc-menu-stack">
        <button id="btn-hero-play" class="vc-btn primary hero-btn">
          ${hasWorlds ? `Play · ${escapeHtml(this.worlds[0].name)}` : 'Play Survival'}
        </button>
        <button id="btn-hero-worlds" class="vc-btn hero-btn">
          ${hasWorlds ? `Worlds (${this.worlds.length})` : 'New World / Creative'}
        </button>
        <button id="btn-hero-settings" class="vc-btn hero-btn">Settings</button>
      </div>

      <div class="vc-menu-footer">
        <span><b>Move</b> WASD / Joystick • <b>Fight/Mine</b> Click / Hold • <b>Use/Bow/Door/Chest</b> Right-Click / Tap • <b>Bag</b> E</span>
        <span>VoxelCraft v5.2 · Complete Edition</span>
      </div>
    `;

    screen.querySelector('#btn-hero-play')?.addEventListener('click', () => {
      this.game.audio.unlock();
      if (hasWorlds) {
        void this.game.loadAndPlayWorld(this.worlds[0].id);
      } else {
        void this.game.createAndPlayWorld('Emerald Valley', Math.floor(Math.random() * 999999), 'survival');
      }
    });
    screen.querySelector('#btn-hero-worlds')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.setMode('worlds');
    });
    screen.querySelector('#btn-hero-settings')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.setMode('settings');
    });
    this.root.appendChild(screen);
  }

  private renderWorlds(): void {
    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    screen.innerHTML = `
      <div class="vc-panel">
        <div class="vc-panel-header">
          <h2 class="vc-panel-title">Worlds</h2>
          <div class="vc-row">
            <label class="vc-btn small" for="import-world-input">Import JSON</label>
            <input id="import-world-input" type="file" accept=".json,application/json" style="display:none" />
            <button id="btn-worlds-back" class="vc-btn small">Back</button>
          </div>
        </div>
        <div id="world-list" class="vc-world-list"></div>
        <div class="muted-label">CREATE NEW WORLD</div>
        <div class="vc-form-grid">
          <input id="new-world-name" class="vc-input" placeholder="World name" maxlength="32" value="Emerald Valley" />
          <input id="new-world-seed" class="vc-input" placeholder="Random seed" type="number" />
          <select id="new-world-mode" class="vc-select">
            <option value="survival">Survival</option>
            <option value="creative">Creative</option>
          </select>
          <button id="btn-create-world" class="vc-btn primary">Create</button>
        </div>
      </div>
    `;
    const listEl = screen.querySelector('#world-list')!;
    if (this.worlds.length === 0) {
      listEl.innerHTML = `<div class="muted-label" style="padding:12px;text-align:center;">No saved worlds yet — create your first world below!</div>`;
    } else {
      for (const w of this.worlds) {
        const row = document.createElement('div');
        row.className = 'vc-world-row';
        row.innerHTML = `
          <div class="vc-world-meta">
            <div class="vc-world-name-row">
              <div class="vc-world-name">${escapeHtml(w.name)}</div>
              <span class="vc-mode-chip ${w.mode}">${w.mode}</span>
            </div>
            <div class="vc-world-sub">Seed ${w.seed} • ${new Date(w.updatedAt).toLocaleDateString()}</div>
          </div>
          <div class="vc-row">
            <button class="vc-btn primary small" data-play="${w.id}">Play</button>
            <button class="vc-btn small" data-export="${w.id}">Export</button>
            <button class="vc-btn danger small" data-del="${w.id}">Del</button>
          </div>
        `;
        row.querySelector('[data-play]')?.addEventListener('click', () => void this.game.loadAndPlayWorld(w.id));
        row.querySelector('[data-export]')?.addEventListener('click', async () => {
          const json = await this.game.exportWorld(w.id);
          if (!json) return;
          const blob = new Blob([json], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = `${w.name.replace(/[^a-z0-9_-]/gi, '_')}.voxelcraft.json`;
          a.click(); URL.revokeObjectURL(url);
          this.showToast('Exported world JSON');
        });
        row.querySelector('[data-del]')?.addEventListener('click', () => void this.game.deleteWorld(w.id));
        listEl.appendChild(row);
      }
    }
    screen.querySelector('#btn-worlds-back')?.addEventListener('click', () => this.setMode('title'));
    screen.querySelector('#btn-create-world')?.addEventListener('click', () => {
      const name = (screen.querySelector('#new-world-name') as HTMLInputElement).value;
      const seedRaw = (screen.querySelector('#new-world-seed') as HTMLInputElement).value;
      const seed = seedRaw ? Number(seedRaw) : Math.floor(Math.random() * 999999);
      const mode = (screen.querySelector('#new-world-mode') as HTMLSelectElement).value as GameMode;
      void this.game.createAndPlayWorld(name, seed, mode);
    });
    screen.querySelector('#import-world-input')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      await this.game.importWorld(await file.text());
    });
    this.root.appendChild(screen);
  }

  private renderPlayingHud(): void {
    const underwater = document.createElement('div');
    underwater.className = 'hud-underwater';
    this.underwaterEl = underwater;
    this.root.appendChild(underwater);

    const hurt = document.createElement('div');
    hurt.className = 'hud-hurt-flash';
    this.hurtEl = hurt;
    this.root.appendChild(hurt);

    const cross = document.createElement('div');
    cross.className = 'hud-crosshair';
    this.root.appendChild(cross);

    const targetPill = document.createElement('div');
    targetPill.className = 'hud-target-pill';
    this.targetLabelEl = targetPill;
    this.lastTargetLabel = '';
    this.root.appendChild(targetPill);

    const compass = document.createElement('div');
    compass.className = 'hud-compass';
    compass.textContent = 'N';
    this.compassEl = compass;
    this.root.appendChild(compass);

    const skyWrap = document.createElement('div');
    skyWrap.className = 'hud-sky-wrap';
    const skyToggle = document.createElement('button');
    skyToggle.id = 'btn-hud-sky';
    skyToggle.className = `vc-btn small hud-icon-btn ${this.skyMenuOpen ? 'active' : ''}`;
    skyToggle.title = 'Sky, Weather & Shaders';
    skyToggle.innerHTML = `${SUN_ICON_SVG}<span>Sky</span>`;
    skyWrap.appendChild(skyToggle);

    const skyPopover = document.createElement('div');
    skyPopover.className = 'hud-sky-popover';
    skyPopover.style.display = this.skyMenuOpen ? 'flex' : 'none';
    this.skyPopoverEl = skyPopover;

    const presets: Array<['dawn' | 'day' | 'golden' | 'night', string]> = [
      ['dawn', 'Dawn'], ['day', 'Day'], ['golden', 'Golden'], ['night', 'Night'],
    ];
    for (const [id, label] of presets) {
      const btn = document.createElement('button');
      btn.className = 'demo-pill';
      btn.textContent = label;
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); e.preventDefault();
        this.game.setDayTimePreset(id);
      });
      this.timePillEls[id] = btn;
      skyPopover.appendChild(btn);
    }
    const rainBtn = document.createElement('button');
    rainBtn.className = 'demo-pill';
    rainBtn.textContent = 'Clear';
    rainBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      this.game.toggleRain();
    });
    this.rainPillEl = rainBtn;
    skyPopover.appendChild(rainBtn);

    const shaderBtn = document.createElement('button');
    shaderBtn.className = `demo-pill ${this.settings.shadersEnabled ? 'active' : ''}`;
    shaderBtn.textContent = this.settings.shadersEnabled ? 'Shaders: ON' : 'Shaders: OFF';
    shaderBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      this.game.toggleShaders();
    });
    this.shaderPillEl = shaderBtn;
    skyPopover.appendChild(shaderBtn);

    skyToggle.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      this.skyMenuOpen = !this.skyMenuOpen;
      skyToggle.classList.toggle('active', this.skyMenuOpen);
      if (this.skyPopoverEl) this.skyPopoverEl.style.display = this.skyMenuOpen ? 'flex' : 'none';
    });
    skyWrap.appendChild(skyPopover);
    this.root.appendChild(skyWrap);

    const f3 = document.createElement('div');
    f3.className = 'hud-f3';
    f3.style.display = this.settings.showF3 ? 'block' : 'none';
    this.f3El = f3;
    this.root.appendChild(f3);

    const topRight = document.createElement('div');
    topRight.className = 'hud-top-right';
    topRight.innerHTML = `
      <button id="btn-hud-goals" class="vc-btn small hud-icon-btn" title="Goals / Advancements">${TROPHY_ICON_SVG}<span id="goals-count">0/${ACHIEVEMENTS.length}</span></button>
      <button id="btn-hud-bag" class="vc-btn primary small">Bag (E)</button>
      <button id="btn-hud-f3" class="vc-btn small">F3</button>
      <button id="btn-hud-pause" class="vc-btn small hud-icon-btn" aria-label="Pause" title="Pause">${PAUSE_ICON_SVG}</button>
    `;
    this.goalsCountEl = topRight.querySelector('#goals-count');
    topRight.querySelector('#btn-hud-goals')?.addEventListener('click', () => this.game.toggleGoals());
    topRight.querySelector('#btn-hud-bag')?.addEventListener('click', () => this.game.toggleInventory());
    topRight.querySelector('#btn-hud-f3')?.addEventListener('click', () => this.game.toggleF3());
    topRight.querySelector('#btn-hud-pause')?.addEventListener('click', () => this.game.handleBackAction());
    this.root.appendChild(topRight);

    if (this.settings.showMinimap) {
      const mmWrap = document.createElement('div');
      mmWrap.className = 'hud-minimap-wrap';
      const mmCanvas = document.createElement('canvas');
      mmCanvas.id = 'vc-minimap';
      mmWrap.appendChild(mmCanvas);
      const mmPin = document.createElement('div');
      mmPin.className = 'hud-minimap-n';
      mmPin.textContent = 'N';
      mmWrap.appendChild(mmPin);
      this.root.appendChild(mmWrap);
    }

    const bc = document.createElement('div');
    bc.className = 'hud-bottom-center';

    const itemLabel = document.createElement('div');
    itemLabel.className = 'hud-item-label';
    this.itemLabelEl = itemLabel;
    bc.appendChild(itemLabel);

    const isCreative = this.game.getMeta()?.mode === 'creative';
    const creativeChip = document.createElement('div');
    creativeChip.className = 'hud-creative-chip';
    creativeChip.textContent = 'CREATIVE MODE · Double-tap Space/▲ to Fly';
    creativeChip.style.display = isCreative ? 'inline-block' : 'none';
    this.creativeChipEl = creativeChip;
    bc.appendChild(creativeChip);

    const airRow = document.createElement('div');
    airRow.className = 'hud-air-row';
    airRow.style.display = 'none';
    this.airEl = airRow;
    bc.appendChild(airRow);

    const curArmor = Math.max(0, Math.min(20, Math.round(this.game.getArmorPoints())));
    const armorRow = document.createElement('div');
    armorRow.className = 'hud-armor-row';
    armorRow.style.display = !isCreative && curArmor > 0 ? 'flex' : 'none';
    let aHtml = '';
    for (let i = 0; i < 10; i++) {
      aHtml += armorSvg(curArmor >= (i + 1) * 2 ? 'full' : curArmor === i * 2 + 1 ? 'half' : 'empty');
    }
    armorRow.innerHTML = aHtml;
    this.armorEl = armorRow;
    this.lastArmor = curArmor;
    bc.appendChild(armorRow);

    const vitals = document.createElement('div');
    vitals.className = 'hud-vitals';
    vitals.style.display = isCreative ? 'none' : 'flex';
    const curHp = Number.isFinite(this.game.getHealth()) ? Math.max(0, Math.min(20, Math.round(this.game.getHealth()))) : 20;
    const curFood = Number.isFinite(this.game.getHunger()) ? Math.max(0, Math.min(20, Math.round(this.game.getHunger()))) : 20;
    this.heartsEl = document.createElement('div');
    this.heartsEl.className = `hud-bar-pill${curHp > 0 && curHp <= 6 ? ' low-hp' : ''}`;
    this.heartsEl.title = `${curHp}/20 HP`;
    this.heartsEl.setAttribute('aria-label', `Health ${curHp} of 20`);
    let hHtml = '';
    for (let i = 0; i < 10; i++) {
      hHtml += heartSvg(curHp >= (i + 1) * 2 ? 'full' : curHp === i * 2 + 1 ? 'half' : 'empty');
    }
    this.heartsEl.innerHTML = hHtml;
    this.lastHealth = curHp;

    this.hungerEl = document.createElement('div');
    this.hungerEl.className = `hud-bar-pill${curFood <= 6 ? ' low-food' : ''}`;
    this.hungerEl.title = `${curFood}/20 Hunger`;
    this.hungerEl.setAttribute('aria-label', `Hunger ${curFood} of 20`);
    let fHtml = '';
    for (let i = 0; i < 10; i++) {
      fHtml += foodSvg(curFood >= (i + 1) * 2 ? 'full' : curFood === i * 2 + 1 ? 'half' : 'empty');
    }
    this.hungerEl.innerHTML = fHtml;
    this.lastHunger = curFood;
    this.lastMode = this.game.getMeta()?.mode ?? 'survival';

    vitals.appendChild(this.heartsEl);
    vitals.appendChild(this.hungerEl);
    this.vitalsWrap = vitals;
    bc.appendChild(vitals);

    const xpState = this.game.getXpState();
    const xpWrap = document.createElement('div');
    xpWrap.className = 'hud-xp-wrap';
    const xpFill = document.createElement('div');
    xpFill.className = 'hud-xp-fill';
    xpFill.style.width = `${Math.round(Math.min(1, xpState.xp / Math.max(1, xpState.needed)) * 100)}%`;
    const xpLvl = document.createElement('div');
    xpLvl.className = 'hud-xp-level';
    xpLvl.textContent = xpState.level > 0 ? String(xpState.level) : '';
    this.xpFillEl = xpFill;
    this.xpLevelEl = xpLvl;
    xpWrap.appendChild(xpFill);
    xpWrap.appendChild(xpLvl);
    bc.appendChild(xpWrap);

    const hb = document.createElement('div');
    hb.className = 'hud-hotbar';
    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('button');
      slot.className = 'inv-slot';
      slot.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); e.preventDefault();
        this.game.audio.unlock();
        this.game.selectHotbar(i);
      });
      this.hotbarSlotEls.push(slot);
      hb.appendChild(slot);
    }
    const more = document.createElement('button');
    more.className = 'hotbar-more-btn';
    more.textContent = 'Bag';
    more.title = 'Open Inventory & Crafting (E)';
    more.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      this.game.toggleInventory();
    });
    hb.appendChild(more);
    bc.appendChild(hb);
    this.root.appendChild(bc);

    if (this.settings.showTouchControls) {
      const joyBase = document.createElement('div');
      joyBase.className = 'touch-joystick-base';
      const joyKnob = document.createElement('div');
      joyKnob.className = 'touch-joystick-knob';
      joyBase.appendChild(joyKnob);
      this.root.appendChild(joyBase);
      this.game.input.setJoystickElements(joyBase, joyKnob);

      const rightPad = document.createElement('div');
      rightPad.className = 'touch-right-pad';
      const flyDownBtn = document.createElement('button');
      flyDownBtn.className = 'touch-btn';
      flyDownBtn.textContent = '▼ DN';
      flyDownBtn.style.display = 'none';
      this.flyDownBtnEl = flyDownBtn;
      this.game.input.bindFlyDownButton(flyDownBtn);

      const row = document.createElement('div');
      row.className = 'touch-action-row';
      const sneakBtn = document.createElement('button');
      sneakBtn.className = 'touch-btn';
      sneakBtn.textContent = 'SNK';
      this.sneakBtnEl = sneakBtn;
      sneakBtn.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); e.preventDefault();
        sneakBtn.classList.toggle('active', this.game.input.toggleSneak());
      });
      const jumpBtn = document.createElement('button');
      jumpBtn.className = 'touch-btn jump';
      jumpBtn.textContent = '▲';
      this.game.input.bindJumpButton(jumpBtn);

      row.appendChild(sneakBtn);
      row.appendChild(jumpBtn);
      rightPad.appendChild(flyDownBtn);
      rightPad.appendChild(row);
      this.root.appendChild(rightPad);
    } else {
      this.game.input.setJoystickElements(null, null);
    }

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 58 58');
    svg.classList.add('break-ring');
    svg.style.display = 'none';
    const bgC = document.createElementNS(ns, 'circle');
    bgC.setAttribute('cx', '29'); bgC.setAttribute('cy', '29'); bgC.setAttribute('r', '24');
    bgC.setAttribute('fill', 'none'); bgC.setAttribute('stroke', 'rgba(0,0,0,0.45)'); bgC.setAttribute('stroke-width', '5');
    const fgC = document.createElementNS(ns, 'circle');
    fgC.setAttribute('cx', '29'); fgC.setAttribute('cy', '29'); fgC.setAttribute('r', '24');
    fgC.setAttribute('fill', 'none'); fgC.setAttribute('stroke', '#ffffff'); fgC.setAttribute('stroke-width', '5');
    fgC.setAttribute('stroke-linecap', 'round');
    const circ = 2 * Math.PI * 24;
    fgC.setAttribute('stroke-dasharray', String(circ));
    fgC.setAttribute('stroke-dashoffset', String(circ));
    fgC.setAttribute('transform', 'rotate(-90 29 29)');
    svg.appendChild(bgC); svg.appendChild(fgC);
    this.breakRingEl = svg; this.breakCircleEl = fgC;
    this.root.appendChild(svg);
  }

  private renderDead(): void {
    const screen = document.createElement('div');
    screen.className = 'vc-screen death-screen';
    screen.innerHTML = `
      <h1 class="vc-death-title">You Died!</h1>
      <p class="vc-death-sub">${escapeHtml(this.lastDeathReason || 'Out of health')}</p>
      <div style="display:flex;flex-direction:column;gap:10px;align-items:center;">
        <button id="btn-respawn" class="vc-btn primary hero-btn">Respawn at Bed / Cabin</button>
        <button id="btn-dead-title" class="vc-btn hero-btn">Title Screen</button>
      </div>
    `;
    screen.querySelector('#btn-respawn')?.addEventListener('click', () => this.game.respawn());
    screen.querySelector('#btn-dead-title')?.addEventListener('click', () => void this.game.returnToTitle());
    this.root.appendChild(screen);
  }

  private renderPause(): void {
    const meta = this.game.getMeta();
    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    screen.innerHTML = `
      <div class="vc-panel" style="max-width:360px;text-align:center;">
        <h2 class="vc-panel-title" style="margin-bottom:4px;">Paused</h2>
        <div class="muted-label" style="margin-bottom:16px;">${meta ? `${escapeHtml(meta.name)} • Seed ${meta.seed}` : ''}</div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <button id="btn-resume" class="vc-btn primary">Resume Game</button>
          <button id="btn-pause-inv" class="vc-btn">Inventory & Crafting</button>
          <button id="btn-pause-settings" class="vc-btn">Settings</button>
          <button id="btn-pause-respawn" class="vc-btn">Respawn at Cabin</button>
          <button id="btn-pause-save" class="vc-btn">Save World</button>
          <button id="btn-pause-quit" class="vc-btn danger">Save & Quit to Title</button>
        </div>
      </div>
    `;
    screen.querySelector('#btn-resume')?.addEventListener('click', () => this.game.setUiMode('playing'));
    screen.querySelector('#btn-pause-inv')?.addEventListener('click', () => this.game.toggleInventory());
    screen.querySelector('#btn-pause-settings')?.addEventListener('click', () => this.setMode('settings'));
    screen.querySelector('#btn-pause-respawn')?.addEventListener('click', () => this.game.respawn());
    screen.querySelector('#btn-pause-save')?.addEventListener('click', async () => {
      await this.game.saveCurrentWorld();
      this.showToast('World saved!');
    });
    screen.querySelector('#btn-pause-quit')?.addEventListener('click', () => void this.game.returnToTitle());
    this.root.appendChild(screen);
  }

  private describeItem(id: number, slot?: InventorySlot | null): { name: string; badge: string; detail: string } {
    const def = getItemDef(id);
    if (!id || def.name === 'Empty') return { name: 'Empty Slot', badge: '', detail: 'Tap or hover any item to inspect' };
    let badge = def.isBlock ? 'BLOCK' : 'ITEM';
    const notes: string[] = [];
    if (def.armorSlot && def.armorPoints) {
      badge = `${def.armorSlot.toUpperCase()} · +${def.armorPoints} DEF`;
      notes.push('Click to equip');
    } else if (def.foodRestore) {
      badge = `FOOD · +${def.foodRestore} HUNGER`;
      notes.push(`Heals +${def.foodRestore >= 5 ? 2 : 1} HP when hurt`);
    } else if (def.toolCategory) {
      const tiers = ['', 'WOOD', 'STONE', 'IRON', 'DIAMOND'];
      const tier = def.toolTier ? `${tiers[def.toolTier]} ` : '';
      badge = `${tier}${def.toolCategory.toUpperCase()}`;
      if (def.toolSpeed) notes.push(`Speed ${def.toolSpeed}×`);
    } else if (!def.isBlock) {
      if (def.name.includes('Ingot')) badge = 'METAL INGOT';
      else if (def.name.includes('Bucket')) badge = 'TOOL · BUCKET';
      else if (def.name === 'Flint & Steel') badge = 'TOOL · IGNITER';
      else badge = 'MATERIAL';
    }
    if (def.fuelTicks) notes.push(`Fuel (${Math.max(1, Math.round(def.fuelTicks / 160))}× smelt)`);
    if (slot?.durability !== undefined && def.maxDurability) {
      notes.push(`Durability ${slot.durability}/${def.maxDurability}`);
    } else if (slot && slot.count > 1) {
      notes.push(`Stack ×${slot.count}`);
    }
    return { name: def.name, badge, detail: notes.join(' · ') || 'Ready to craft or place' };
  }

  private createInspectorBar(): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'mc-inspector';
    this.inspectorEl = bar;
    this.setInspected(0, null);
    return bar;
  }

  private setInspected(id: number, slot?: InventorySlot | null): void {
    if (!this.inspectorEl) return;
    if (!id) {
      this.inspectorEl.innerHTML = `<div class="mc-inspector-empty">Tap or hover any item to see its exact name & stats</div>`;
      return;
    }
    const info = this.describeItem(id, slot);
    const url = this.game.atlas.iconDataUrl(id);
    this.inspectorEl.innerHTML = `
      <img class="mc-inspector-ico" src="${url}" alt="${escapeHtml(info.name)}" />
      <div class="mc-inspector-meta">
        <div class="mc-inspector-top">
          <span class="mc-inspector-name">${escapeHtml(info.name)}</span>
          ${info.badge ? `<span class="mc-inspector-badge">${escapeHtml(info.badge)}</span>` : ''}
        </div>
        <div class="mc-inspector-sub">${escapeHtml(info.detail)}</div>
      </div>
    `;
  }

  private bindInspect(el: HTMLElement, id: number, slot?: InventorySlot | null): void {
    if (!id) return;
    el.addEventListener('pointerenter', () => {
      if (performance.now() < this.inspectLockUntil) return;
      this.setInspected(id, slot);
    });
    el.addEventListener('focus', () => this.setInspected(id, slot));
  }

  private clearCraftGridToBag(inv: (InventorySlot | null)[]): void {
    for (let i = 0; i < this.craftGrid.length; i++) {
      const s = this.craftGrid[i];
      if (s) {
        addItemToInventory(inv, s.id, s.count);
        this.craftGrid[i] = null;
      }
    }
  }

  /** Map a recipe's minimal pattern/shapeless list into gridSize*gridSize slot IDs (centered). */
  private getRecipeGridTargets(recipe: CraftingRecipe, gridSize: 2 | 3): number[] {
    const targets = new Array<number>(gridSize * gridSize).fill(0);
    if (recipe.shapeless) {
      recipe.shapeless.forEach((id, i) => {
        if (i < targets.length) targets[i] = id;
      });
      return targets;
    }
    if (recipe.pattern) {
      const ph = recipe.pattern.length;
      const pw = recipe.pattern[0]?.length ?? 0;
      const offY = Math.max(0, Math.floor((gridSize - ph) / 2));
      const offX = Math.max(0, Math.floor((gridSize - pw) / 2));
      for (let r = 0; r < ph && r + offY < gridSize; r++) {
        for (let c = 0; c < pw && c + offX < gridSize; c++) {
          targets[(r + offY) * gridSize + (c + offX)] = recipe.pattern[r][c] ?? 0;
        }
      }
    }
    return targets;
  }

  private loadRecipeIntoGrid(recipe: CraftingRecipe, gridSize: 2 | 3): void {
    const inv = this.game.getInventory();
    this.clearCraftGridToBag(inv);
    this.selectedInvSlot = null;
    this.ghostRecipe = recipe;
    const targets = this.getRecipeGridTargets(recipe, gridSize);

    // Group grid cell positions by required item ID so we distribute evenly across matching slots
    const neededCells = new Map<number, number[]>();
    for (let g = 0; g < targets.length; g++) {
      const id = targets[g];
      if (id <= 0) continue;
      const list = neededCells.get(id) ?? [];
      list.push(g);
      neededCells.set(id, list);
    }

    for (const [id, cells] of neededCells) {
      const maxStack = getItemDef(id).maxStack || 1;
      const have = countItem(inv, id);
      if (have <= 0) continue;
      const perCell = have >= cells.length ? Math.min(maxStack, Math.floor(have / cells.length)) : 1;
      let filled = 0;
      for (const cellIdx of cells) {
        if (filled >= have) break;
        const want = Math.min(perCell, have - filled);
        if (want <= 0) continue;
        // Pull `want` from inventory
        let rem = want;
        for (let sIdx = 0; sIdx < inv.length && rem > 0; sIdx++) {
          const s = inv[sIdx];
          if (s && s.id === id) {
            const take = Math.min(rem, s.count);
            s.count -= take;
            rem -= take;
            if (s.count <= 0) inv[sIdx] = null;
          }
        }
        const got = want - rem;
        if (got > 0) {
          this.craftGrid[cellIdx] = { id, count: got };
          filled += got;
        }
      }
    }
  }

  private computeMaxGridCrafts(gridSize: 2 | 3): number {
    let max = Infinity;
    let hasAny = false;
    for (let g = 0; g < gridSize * gridSize; g++) {
      const s = this.craftGrid[g];
      if (s) {
        hasAny = true;
        if (s.count < max) max = s.count;
      }
    }
    return hasAny && Number.isFinite(max) ? max : 0;
  }

  private craftFromGrid(gridSize: 2 | 3, craftAll: boolean): boolean {
    const inv = this.game.getInventory();
    const activeCells = this.craftGrid.slice(0, gridSize * gridSize);
    const matched = matchCraftingGrid(activeCells.map((s) => (s ? s.id : 0)), gridSize);
    if (!matched) return false;
    const times = craftAll ? this.computeMaxGridCrafts(gridSize) : 1;
    let crafted = 0;
    for (let t = 0; t < times; t++) {
      const leftover = addItemToInventory(inv, matched.result.id, matched.result.count);
      if (leftover > 0) {
        if (crafted === 0) this.showToast('Inventory full!');
        break;
      }
      for (let g = 0; g < gridSize * gridSize; g++) {
        const s = this.craftGrid[g];
        if (s) {
          s.count -= 1;
          if (s.count <= 0) this.craftGrid[g] = null;
        }
      }
      crafted += 1;
    }
    if (crafted > 0) {
      this.game.audio.playCraft();
      const total = crafted * matched.result.count;
      this.showToast(`Crafted ${total}× ${matched.name}`);
      this.setInspected(matched.result.id, { id: matched.result.id, count: total });
      return true;
    }
    return false;
  }

  /** Authentic Minecraft-style Inventory & Crafting Table with Recipe Book auto-fill, ghost hints, armor column, and live inspector */
  private renderInventory(isTable: boolean): void {
    const prevRb = this.root.querySelector('#recipe-book') as HTMLElement | null;
    if (prevRb) this.recipeBookScroll = prevRb.scrollTop;
    this.root.innerHTML = ''; // prevent stacked DOM overlays on re-render!
    const inv = this.game.getInventory();
    const gridSize: 2 | 3 = isTable ? 3 : 2;
    const activeCells = this.craftGrid.slice(0, gridSize * gridSize);
    const matched = matchCraftingGrid(activeCells.map((s) => (s ? s.id : 0)), gridSize);
    const maxCrafts = matched ? this.computeMaxGridCrafts(gridSize) : 0;
    const ghostTargets = this.ghostRecipe ? this.getRecipeGridTargets(this.ghostRecipe, gridSize) : null;

    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    const panel = document.createElement('div');
    panel.className = 'mc-panel';
    panel.innerHTML = `
      <div class="mc-header">
        <h2 class="mc-title">${isTable ? 'Crafting' : 'Inventory'}</h2>
        <button id="btn-close-inv" class="mc-close-btn" aria-label="Close">✕</button>
      </div>
      <div id="mc-inspector-mount"></div>
      <div class="mc-layout">
        <div class="mc-book">
          <div class="mc-book-tabs">
            <button id="rb-tab-all" class="mc-tab ${this.recipeFilter === 'all' ? 'active' : ''}">All</button>
            <button id="rb-tab-craft" class="mc-tab ${this.recipeFilter === 'craftable' ? 'active' : ''}">Can Craft</button>
          </div>
          <div id="recipe-book" class="mc-recipe-list"></div>
        </div>
        <div class="mc-main">
          <div class="mc-top-station ${isTable ? 'table-mode' : 'bag-mode'}">
            ${!isTable ? `
              <div class="mc-equip-cluster">
                <div id="armor-rack" class="mc-armor-col"></div>
                <div class="mc-avatar-box" title="Armor Defense ${this.game.getArmorPoints()}/20">
                  ${PLAYER_AVATAR_SVG}
                  <span class="mc-armor-pill">DEF ${this.game.getArmorPoints()}/20</span>
                </div>
              </div>
            ` : ''}
            <div class="mc-craft-cluster">
              <div class="mc-section-label">${isTable ? 'Crafting Table (3×3)' : 'Crafting (2×2)'}</div>
              <div class="mc-craft-row">
                <div id="craft-grid-el" class="mc-craft-grid grid-${gridSize}"></div>
                <div class="mc-arrow" aria-hidden="true">➜</div>
                <div class="mc-result-col">
                  <button id="craft-result-slot" class="mc-slot mc-result-slot ${matched ? 'ready' : ''}" title="${matched ? `Craft ${matched.name}` : 'Place matching ingredients'}"></button>
                </div>
              </div>
              <div class="mc-craft-actions">
                <button id="btn-craft-clear" class="mc-mini-btn">Clear</button>
                ${matched && maxCrafts > 1 ? `<button id="btn-craft-max" class="mc-mini-btn primary">Craft ×${maxCrafts * matched.result.count}</button>` : ''}
              </div>
            </div>
          </div>
          ${this.ghostRecipe && !matched ? `<div id="mc-missing-row" class="mc-missing-row"></div>` : ''}
          <div class="mc-section-label">Inventory</div>
          <div id="bag-grid" class="mc-inv-grid"></div>
          <div class="mc-section-label" style="margin-top:7px;">Hotbar</div>
          <div id="inv-hotbar-grid" class="mc-inv-grid"></div>
        </div>
      </div>
    `;
    screen.appendChild(panel);
    this.root.appendChild(screen);

    const inspBar = this.createInspectorBar();
    panel.querySelector('#mc-inspector-mount')!.appendChild(inspBar);
    if (this.selectedInvSlot !== null && inv[this.selectedInvSlot]) {
      this.setInspected(inv[this.selectedInvSlot]!.id, inv[this.selectedInvSlot]);
    } else if (matched) {
      this.setInspected(matched.result.id, { id: matched.result.id, count: matched.result.count });
    }

    panel.querySelector('#btn-close-inv')?.addEventListener('click', () => this.game.setUiMode('playing'));
    panel.querySelector('#rb-tab-all')?.addEventListener('click', () => {
      this.recipeFilter = 'all'; this.renderInventory(isTable);
    });
    panel.querySelector('#rb-tab-craft')?.addEventListener('click', () => {
      this.recipeFilter = 'craftable'; this.renderInventory(isTable);
    });
    panel.querySelector('#btn-craft-clear')?.addEventListener('click', () => {
      this.game.audio.playClick();
      this.clearCraftGridToBag(inv);
      this.ghostRecipe = null;
      this.renderInventory(isTable);
    });
    panel.querySelector('#btn-craft-max')?.addEventListener('click', () => {
      if (this.craftFromGrid(gridSize, true)) this.renderInventory(isTable);
    });

    // Missing ingredients hint strip when a recipe pattern is loaded but incomplete
    const missingEl = panel.querySelector('#mc-missing-row');
    if (missingEl && this.ghostRecipe) {
      const needMap = getRecipeIngredients(this.ghostRecipe);
      const chips: string[] = [];
      for (const [id, qty] of needMap) {
        const inGrid = activeCells.reduce((acc, s) => acc + (s && s.id === id ? s.count : 0), 0);
        const totalHave = inGrid + countItem(inv, id);
        const ok = totalHave >= qty;
        chips.push(
          `<span class="mc-need-chip ${ok ? 'ok' : 'miss'}">` +
          `<img src="${this.game.atlas.iconDataUrl(id)}" alt="${escapeHtml(getItemDef(id).name)}" />` +
          `<span>${escapeHtml(getItemDef(id).name)} ${totalHave}/${qty}</span></span>`,
        );
      }
      missingEl.innerHTML = `<span class="mc-need-lbl">Recipe:</span>${chips.join('')}`;
    }

    // Visual Crafting Grid (with red ghost hints for missing recipe slots!)
    const cgEl = panel.querySelector('#craft-grid-el')!;
    for (let g = 0; g < gridSize * gridSize; g++) {
      const btn = document.createElement('button');
      btn.className = 'mc-slot';
      const cur = this.craftGrid[g];
      if (cur) {
        this.renderSlotContents(btn, cur);
        this.bindInspect(btn, cur.id, cur);
      } else if (ghostTargets && ghostTargets[g] > 0) {
        const gid = ghostTargets[g];
        btn.classList.add('ghost-hint');
        btn.innerHTML = `<img class="mc-ghost-img" src="${this.game.atlas.iconDataUrl(gid)}" alt="${escapeHtml(getItemDef(gid).name)}" />`;
        btn.title = `Need: ${getItemDef(gid).name}`;
        this.bindInspect(btn, gid, null);
      }
      btn.addEventListener('click', () => {
        this.game.audio.playClick();
        if (this.selectedInvSlot !== null && inv[this.selectedInvSlot]) {
          const src = inv[this.selectedInvSlot]!;
          const existing = this.craftGrid[g];
          if (!existing) {
            this.craftGrid[g] = { id: src.id, count: 1, durability: src.durability };
            src.count -= 1;
            if (src.count <= 0) inv[this.selectedInvSlot] = null;
          } else if (existing.id === src.id && getItemDef(existing.id).maxStack > existing.count) {
            existing.count += 1;
            src.count -= 1;
            if (src.count <= 0) inv[this.selectedInvSlot] = null;
          }
          if (!inv[this.selectedInvSlot]) this.selectedInvSlot = null;
          this.ghostRecipe = null;
        } else if (this.craftGrid[g]) {
          const back = this.craftGrid[g]!;
          addItemToInventory(inv, back.id, back.count);
          this.craftGrid[g] = null;
        }
        this.renderInventory(isTable);
      });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (this.craftGrid[g]) {
          const back = this.craftGrid[g]!;
          addItemToInventory(inv, back.id, 1);
          back.count -= 1;
          if (back.count <= 0) this.craftGrid[g] = null;
          this.game.audio.playClick();
          this.renderInventory(isTable);
        }
      });
      cgEl.appendChild(btn);
    }

    const resBtn = panel.querySelector('#craft-result-slot') as HTMLButtonElement;
    if (matched) {
      this.renderSlotContents(resBtn, { id: matched.result.id, count: matched.result.count });
      this.bindInspect(resBtn, matched.result.id, { id: matched.result.id, count: matched.result.count });
      resBtn.addEventListener('click', (e) => {
        if (this.craftFromGrid(gridSize, (e as MouseEvent).shiftKey)) {
          this.renderInventory(isTable);
        }
      });
    }

    // Recipe Book: clicking loads exact Minecraft recipe pattern into the crafting grid!
    const rb = panel.querySelector('#recipe-book')!;
    let available = RECIPES.filter((r) => isTable || !r.requiresTable);
    if (this.recipeFilter === 'craftable') {
      available = available.filter((r) => canCraftRecipe(inv, r, isTable));
    }
    available.sort((a, b) => Number(canCraftRecipe(inv, b, isTable)) - Number(canCraftRecipe(inv, a, isTable)));
    if (available.length === 0) {
      rb.innerHTML = `<div class="mc-book-empty">No craftable recipes yet — gather wood, stone, or switch to "All".</div>`;
    } else {
      for (const r of available) {
        const ok = canCraftRecipe(inv, r, isTable);
        const isSelected = this.ghostRecipe?.id === r.id;
        const btn = document.createElement('button');
        btn.className = `mc-recipe-row ${ok ? 'craftable' : 'locked'} ${isSelected ? 'selected' : ''}`;
        btn.innerHTML = `
          <img src="${this.game.atlas.iconDataUrl(r.result.id)}" alt="${escapeHtml(r.name)}" />
          <div class="mc-recipe-meta">
            <div class="mc-recipe-name">${escapeHtml(r.name)}${r.result.count > 1 ? ` <span class="mc-recipe-qty">×${r.result.count}</span>` : ''}</div>
            <div class="mc-recipe-sub">${ok ? 'Tap to fill grid' : 'Tap to preview shape'}</div>
          </div>
        `;
        this.bindInspect(btn, r.result.id, { id: r.result.id, count: r.result.count });
        btn.addEventListener('click', () => {
          this.game.audio.playClick();
          this.inspectLockUntil = performance.now() + 280;
          this.loadRecipeIntoGrid(r, gridSize);
          this.renderInventory(isTable);
          this.setInspected(r.result.id, { id: r.result.id, count: r.result.count });
        });
        rb.appendChild(btn);
      }
      rb.scrollTop = this.recipeBookScroll;
    }

    // Armor column (2x2 inventory) with ghost silhouettes
    const armorRack = panel.querySelector('#armor-rack');
    if (armorRack) {
      const armorArr = this.game.getArmor();
      const armorTitles = ['Helmet Slot', 'Chestplate Slot', 'Leggings Slot', 'Boots Slot'];
      for (let a = 0; a < 4; a++) {
        const btn = document.createElement('button');
        btn.className = 'mc-slot';
        btn.title = armorArr[a] ? `${getItemDef(armorArr[a]!.id).name} (click to unequip)` : armorTitles[a];
        if (armorArr[a]) {
          this.renderSlotContents(btn, armorArr[a]);
          this.bindInspect(btn, armorArr[a]!.id, armorArr[a]);
        } else {
          btn.innerHTML = ARMOR_GHOST_SVGS[a];
        }
        btn.addEventListener('click', () => {
          if (this.game.unequipArmor(a)) this.renderInventory(isTable);
        });
        armorRack.appendChild(btn);
      }
    }

    const bindSlotGrid = (container: Element, startIdx: number, count: number) => {
      for (let i = startIdx; i < startIdx + count; i++) {
        const el = document.createElement('button');
        el.className = 'mc-slot';
        if (this.selectedInvSlot === i) el.classList.add('selected');
        this.renderSlotContents(el, inv[i]);
        if (inv[i]) this.bindInspect(el, inv[i]!.id, inv[i]);
        el.addEventListener('click', () => {
          this.game.audio.playClick();
          if (this.selectedInvSlot === null) {
            if (inv[i]) {
              if (getItemDef(inv[i]!.id).armorSlot) {
                this.game.equipArmorFromSlot(i);
                this.renderInventory(isTable);
                return;
              }
              this.selectedInvSlot = i;
              this.renderInventory(isTable);
            }
          } else if (this.selectedInvSlot === i) {
            this.selectedInvSlot = null;
            this.renderInventory(isTable);
          } else {
            const a = inv[this.selectedInvSlot];
            const b = inv[i];
            if (a && b && a.id === b.id && getItemDef(a.id).maxStack > 1) {
              const move = Math.min(getItemDef(a.id).maxStack - b.count, a.count);
              b.count += move; a.count -= move;
              if (a.count <= 0) inv[this.selectedInvSlot] = null;
            } else {
              inv[this.selectedInvSlot] = b; inv[i] = a;
            }
            this.selectedInvSlot = null;
            this.renderInventory(isTable);
          }
        });
        container.appendChild(el);
      }
    };

    bindSlotGrid(panel.querySelector('#bag-grid')!, 9, 27);
    bindSlotGrid(panel.querySelector('#inv-hotbar-grid')!, 0, 9);
  }

  private renderChest(): void {
    this.root.innerHTML = ''; // prevent stacked DOM overlays on re-render!
    const chest = this.activeChest ?? this.game.getActiveChest();
    const inv = this.game.getInventory();
    if (!chest) { this.game.setUiMode('playing'); return; }
    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    const panel = document.createElement('div');
    panel.className = 'mc-panel';
    panel.style.maxWidth = '520px';
    panel.innerHTML = `
      <div class="mc-header">
        <h2 class="mc-title">Chest</h2>
        <button id="btn-close-chest" class="mc-close-btn" aria-label="Close">✕</button>
      </div>
      <div id="mc-inspector-mount"></div>
      <div class="mc-section-label">Chest Storage (tap item to take)</div>
      <div id="chest-grid" class="mc-inv-grid" style="margin-bottom:10px;"></div>
      <div class="mc-section-label">Your Inventory (tap item to store)</div>
      <div id="chest-inv-grid" class="mc-inv-grid"></div>
    `;
    screen.appendChild(panel);
    this.root.appendChild(screen);
    panel.querySelector('#mc-inspector-mount')!.appendChild(this.createInspectorBar());
    panel.querySelector('#btn-close-chest')?.addEventListener('click', () => this.game.handleBackAction());

    const cGrid = panel.querySelector('#chest-grid')!;
    for (let i = 0; i < 27; i++) {
      const btn = document.createElement('button');
      btn.className = 'mc-slot';
      this.renderSlotContents(btn, chest.slots[i]);
      if (chest.slots[i]) this.bindInspect(btn, chest.slots[i]!.id, chest.slots[i]);
      btn.addEventListener('click', () => {
        const s = chest.slots[i];
        if (!s) return;
        const left = addItemToInventory(inv, s.id, s.count);
        if (left === s.count) { this.showToast('Inventory full'); return; }
        const movedId = s.id;
        if (left > 0) s.count = left; else chest.slots[i] = null;
        this.game.audio.playClick();
        this.renderChest();
        this.setInspected(movedId, null);
      });
      cGrid.appendChild(btn);
    }
    const iGrid = panel.querySelector('#chest-inv-grid')!;
    for (let i = 0; i < 36; i++) {
      const btn = document.createElement('button');
      btn.className = 'mc-slot';
      this.renderSlotContents(btn, inv[i]);
      if (inv[i]) this.bindInspect(btn, inv[i]!.id, inv[i]);
      btn.addEventListener('click', () => {
        const s = inv[i];
        if (!s) return;
        const def = getItemDef(s.id);
        let rem = s.count;
        if (def.maxStack > 1) {
          for (let c = 0; c < 27 && rem > 0; c++) {
            const cs = chest.slots[c];
            if (cs && cs.id === s.id && cs.count < def.maxStack) {
              const take = Math.min(rem, def.maxStack - cs.count);
              cs.count += take; rem -= take;
            }
          }
        }
        for (let c = 0; c < 27 && rem > 0; c++) {
          if (!chest.slots[c]) {
            const take = Math.min(rem, def.maxStack);
            chest.slots[c] = { id: s.id, count: take, durability: s.durability };
            rem -= take;
          }
        }
        if (rem === s.count) { this.showToast('Chest full'); return; }
        const movedId = s.id;
        if (rem > 0) s.count = rem; else inv[i] = null;
        this.game.audio.playClick();
        this.renderChest();
        this.setInspected(movedId, null);
      });
      iGrid.appendChild(btn);
    }
  }

  private renderGoals(): void {
    const unlocked = this.game.getUnlockedGoals();
    const xp = this.game.getXpState();
    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    screen.innerHTML = `
      <div class="vc-panel" style="max-width:740px;">
        <div class="vc-panel-header">
          <h2 class="vc-panel-title">🏆 Advancements (${unlocked.size}/${ACHIEVEMENTS.length}) · Lv.${xp.level}</h2>
          <button id="btn-close-goals" class="vc-btn primary small">Back</button>
        </div>
        <div id="goals-grid" class="goals-list"></div>
      </div>
    `;
    screen.querySelector('#btn-close-goals')?.addEventListener('click', () => this.game.handleBackAction());
    const grid = screen.querySelector('#goals-grid')!;
    for (const a of ACHIEVEMENTS) {
      const done = unlocked.has(a.id);
      const card = document.createElement('div');
      card.className = `goal-card ${done ? 'done' : ''}`;
      card.innerHTML = `
        <div class="goal-icon">${a.icon}</div>
        <div>
          <div class="goal-title">${done ? '✓ ' : ''}${a.title}</div>
          <div class="goal-desc">${a.description}</div>
          <div class="goal-xp">+${a.xpReward} XP</div>
        </div>
      `;
      grid.appendChild(card);
    }
    this.root.appendChild(screen);
  }

  private renderFurnace(): void {
    this.root.innerHTML = ''; // prevent stacked DOM overlays on re-render!
    const f = this.game.getActiveFurnace();
    const inv = this.game.getInventory();
    if (!f) { this.game.setUiMode('playing'); return; }
    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    const panel = document.createElement('div');
    panel.className = 'mc-panel';
    panel.style.maxWidth = '500px';
    panel.innerHTML = `
      <div class="mc-header">
        <h2 class="mc-title">Furnace</h2>
        <button id="btn-close-furnace" class="mc-close-btn" aria-label="Close">✕</button>
      </div>
      <div id="mc-inspector-mount"></div>
      <div class="mc-furnace-station">
        <div class="mc-furnace-col">
          <div class="mc-section-label">Input</div>
          <button id="f-slot-in" class="mc-slot" title="Ore or Raw Meat"></button>
          <div class="mc-furnace-flame">
            <svg viewBox="0 0 12 12" width="18" height="18" aria-hidden="true">
              <path d="M5 1h2v2h1v1h1v2h1v3H9v1H8v1H4v-1H3V9H2V6h1V4h1V3h1V1z" fill="#ff7315"/>
              <path d="M5 4h2v2h1v3H7v1H5V9H4V6h1V4z" fill="#ffe04d"/>
            </svg>
            <div class="mc-furnace-bar"><span id="furnace-burn-bar" style="width:${Math.round((f.burnTime / Math.max(1, f.burnTotal)) * 100)}%"></span></div>
          </div>
          <div class="mc-section-label">Fuel</div>
          <button id="f-slot-fuel" class="mc-slot" title="Coal or Wood"></button>
        </div>
        <div class="mc-furnace-col">
          <div class="mc-arrow" aria-hidden="true">➜</div>
          <div class="mc-furnace-bar"><span id="furnace-cook-bar" style="background:#56c93e;width:${Math.round((f.cookTime / 160) * 100)}%"></span></div>
        </div>
        <div class="mc-furnace-col">
          <div class="mc-section-label">Output</div>
          <button id="f-slot-out" class="mc-slot mc-result-slot" title="Smelted Result"></button>
        </div>
      </div>
      <div class="mc-section-label">Tap an item below to load</div>
      <div id="furnace-inv-grid" class="mc-inv-grid"></div>
    `;
    screen.appendChild(panel);
    this.root.appendChild(screen);
    panel.querySelector('#mc-inspector-mount')!.appendChild(this.createInspectorBar());
    panel.querySelector('#btn-close-furnace')?.addEventListener('click', () => this.game.handleBackAction());
    const inEl = panel.querySelector('#f-slot-in') as HTMLElement;
    const fuelEl = panel.querySelector('#f-slot-fuel') as HTMLElement;
    const outEl = panel.querySelector('#f-slot-out') as HTMLElement;
    this.renderSlotContents(inEl, f.input);
    this.renderSlotContents(fuelEl, f.fuel);
    this.renderSlotContents(outEl, f.output);
    if (f.input) this.bindInspect(inEl, f.input.id, f.input);
    if (f.fuel) this.bindInspect(fuelEl, f.fuel.id, f.fuel);
    if (f.output) this.bindInspect(outEl, f.output.id, f.output);

    const returnSlot = (slotKey: 'input' | 'fuel' | 'output') => {
      const s = f[slotKey];
      if (!s) return;
      for (let i = 0; i < inv.length; i++) {
        if (!inv[i]) {
          const movedId = s.id;
          inv[i] = { ...s }; f[slotKey] = null;
          this.game.audio.playClick();
          this.renderFurnace();
          this.setInspected(movedId, null);
          return;
        }
      }
      this.showToast('Inventory full');
    };
    inEl.addEventListener('click', () => returnSlot('input'));
    fuelEl.addEventListener('click', () => returnSlot('fuel'));
    outEl.addEventListener('click', () => returnSlot('output'));

    const grid = panel.querySelector('#furnace-inv-grid')!;
    for (let i = 0; i < 36; i++) {
      const el = document.createElement('button');
      el.className = 'mc-slot';
      this.renderSlotContents(el, inv[i]);
      if (inv[i]) this.bindInspect(el, inv[i]!.id, inv[i]);
      el.addEventListener('click', () => {
        const s = inv[i];
        if (!s) return;
        const def = getItemDef(s.id);
        const movedId = s.id;
        if (SMELTING_RECIPES[s.id] && (!f.input || f.input.id === s.id)) {
          if (!f.input) f.input = { ...s }; else f.input.count += s.count;
          inv[i] = null;
        } else if (def.fuelTicks && (!f.fuel || f.fuel.id === s.id)) {
          if (!f.fuel) f.fuel = { ...s }; else f.fuel.count += s.count;
          inv[i] = null;
        } else {
          this.setInspected(s.id, s);
          this.showToast('Not smeltable or fuel'); return;
        }
        this.game.audio.playClick();
        this.renderFurnace();
        this.setInspected(movedId, null);
      });
      grid.appendChild(el);
    }
  }

  private renderCreative(): void {
    this.root.innerHTML = '';
    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    const panel = document.createElement('div');
    panel.className = 'mc-panel';
    panel.innerHTML = `
      <div class="mc-header">
        <h2 class="mc-title">Creative Catalog</h2>
        <button id="btn-close-creative" class="mc-close-btn" aria-label="Close">✕</button>
      </div>
      <div id="mc-inspector-mount"></div>
      <div id="creative-grid" class="creative-grid"></div>
    `;
    screen.appendChild(panel);
    this.root.appendChild(screen);
    panel.querySelector('#mc-inspector-mount')!.appendChild(this.createInspectorBar());
    panel.querySelector('#btn-close-creative')?.addEventListener('click', () => this.game.setUiMode('playing'));
    const grid = panel.querySelector('#creative-grid')!;
    for (const id of CREATIVE_CATALOG) {
      const def = getItemDef(id);
      const btn = document.createElement('button');
      btn.className = 'mc-slot';
      btn.title = def.name;
      btn.innerHTML = `<img src="${this.game.atlas.iconDataUrl(id)}" alt="${escapeHtml(def.name)}" />`;
      this.bindInspect(btn, id, { id, count: 1 });
      btn.addEventListener('click', () => {
        this.game.giveCreativeItem(id);
        this.setInspected(id, { id, count: 1 });
        this.showToast(`Equipped ${def.name}`);
      });
      grid.appendChild(btn);
    }
  }

  private renderSettings(): void {
    const s = { ...this.settings };
    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    screen.innerHTML = `
      <div class="vc-panel" style="max-width:620px;">
        <div class="vc-panel-header">
          <h2 class="vc-panel-title">Settings</h2>
          <button id="btn-close-settings" class="vc-btn primary small">Done</button>
        </div>
        <div class="settings-grid">
          <label class="setting-item">
            <span>Render Distance: <b id="lbl-rd">${s.renderDistance}</b> chunks</span>
            <input id="set-rd" type="range" min="2" max="8" step="1" value="${s.renderDistance}" />
          </label>
          <label class="setting-item">
            <span>Look Sensitivity: <b id="lbl-sens">${s.sensitivity.toFixed(1)}</b>×</span>
            <input id="set-sens" type="range" min="0.4" max="2.5" step="0.1" value="${s.sensitivity}" />
          </label>
          <label class="setting-item">
            <span>Audio Volume: <b id="lbl-vol">${Math.round(s.volume * 100)}</b>%</span>
            <input id="set-vol" type="range" min="0" max="1" step="0.05" value="${s.volume}" />
          </label>
          <label class="setting-item">
            <span>Pixel Ratio Cap (Battery/RAM)</span>
            <select id="set-dpr" class="vc-select">
              <option value="1" ${s.pixelRatioCap === 1 ? 'selected' : ''}>1.0× (Lowest RAM / Fastest)</option>
              <option value="1.25" ${s.pixelRatioCap === 1.25 ? 'selected' : ''}>1.25× (Mobile Balanced)</option>
              <option value="1.5" ${s.pixelRatioCap === 1.5 ? 'selected' : ''}>1.5× (Recommended)</option>
              <option value="2" ${s.pixelRatioCap === 2 ? 'selected' : ''}>2.0× (Sharpest)</option>
            </select>
          </label>
          <label class="setting-item">
            <span>Field of View: <b id="lbl-fov">${s.fov ?? 75}</b>°</span>
            <input id="set-fov" type="range" min="60" max="100" step="1" value="${s.fov ?? 75}" />
          </label>
          <label class="setting-item vc-row"><input id="set-shaders" type="checkbox" ${s.shadersEnabled ? 'checked' : ''} /> Vibrant Shaders (sun/water/wind)</label>
          <label class="setting-item vc-row"><input id="set-fancy" type="checkbox" ${s.fancyLeaves ? 'checked' : ''} /> Fancy Leaves (cutout)</label>
          <label class="setting-item vc-row"><input id="set-clouds" type="checkbox" ${s.showClouds !== false ? 'checked' : ''} /> Show 3D Clouds</label>
          <label class="setting-item vc-row"><input id="set-minimap" type="checkbox" ${s.showMinimap !== false ? 'checked' : ''} /> Show Minimap Radar</label>
          <label class="setting-item vc-row"><input id="set-bobbing" type="checkbox" ${s.viewBobbing !== false ? 'checked' : ''} /> View Bobbing</label>
          <label class="setting-item vc-row"><input id="set-autojump" type="checkbox" ${s.autoJump ? 'checked' : ''} /> Auto-Jump Ledges</label>
          <label class="setting-item vc-row"><input id="set-touch" type="checkbox" ${s.showTouchControls ? 'checked' : ''} /> Show Touch Controls</label>
          <label class="setting-item vc-row"><input id="set-invert" type="checkbox" ${s.invertY ? 'checked' : ''} /> Invert Look Y</label>
          <label class="setting-item vc-row"><input id="set-f3" type="checkbox" ${s.showF3 ? 'checked' : ''} /> Show F3 Debug Overlay</label>
        </div>
      </div>
    `;
    const commit = () => { this.settings = { ...s }; this.game.applySettings(s, true); };
    const bindRange = (id: string, lblId: string, fn: (v: number) => string) => {
      const inp = screen.querySelector(`#${id}`) as HTMLInputElement;
      const lbl = screen.querySelector(`#${lblId}`)!;
      inp.addEventListener('input', () => { lbl.textContent = fn(Number(inp.value)); commit(); });
    };
    bindRange('set-rd', 'lbl-rd', (v) => { s.renderDistance = v; return String(v); });
    bindRange('set-sens', 'lbl-sens', (v) => { s.sensitivity = v; return v.toFixed(1); });
    bindRange('set-vol', 'lbl-vol', (v) => { s.volume = v; return String(Math.round(v * 100)); });
    bindRange('set-fov', 'lbl-fov', (v) => { s.fov = v; return String(v); });
    (screen.querySelector('#set-dpr') as HTMLSelectElement).addEventListener('change', (e) => {
      s.pixelRatioCap = Number((e.target as HTMLSelectElement).value); commit();
    });
    const bindCheck = (id: string, fn: (v: boolean) => void) => {
      (screen.querySelector(`#${id}`) as HTMLInputElement).addEventListener('change', (e) => {
        fn((e.target as HTMLInputElement).checked); commit();
      });
    };
    bindCheck('set-shaders', (v) => { s.shadersEnabled = v; });
    bindCheck('set-fancy', (v) => { s.fancyLeaves = v; });
    bindCheck('set-clouds', (v) => { s.showClouds = v; });
    bindCheck('set-minimap', (v) => { s.showMinimap = v; });
    bindCheck('set-bobbing', (v) => { s.viewBobbing = v; });
    bindCheck('set-autojump', (v) => { s.autoJump = v; });
    bindCheck('set-touch', (v) => { s.showTouchControls = v; });
    bindCheck('set-invert', (v) => { s.invertY = v; });
    bindCheck('set-f3', (v) => { s.showF3 = v; });
    screen.querySelector('#btn-close-settings')?.addEventListener('click', () => {
      this.setMode(this.game.getMeta() ? 'pause' : 'title');
    });
    this.root.appendChild(screen);
  }
}

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch),
  );
}
