import { CREATIVE_CATALOG, getItemDef } from '../blocks/items';
import { HudSnapshot, VoxelCraftGame } from '../game/game';
import { canCraftRecipe, craftRecipeOnce } from '../game/inventory';
import { RECIPES, SMELTING_RECIPES, getRecipeIngredients } from '../game/recipes';
import { FurnaceState, GameMode, GameSettings, InventorySlot, UIMode, WorldMetadata } from '../types';

const GRASS_EMBLEM_SVG = `
<svg class="vc-emblem" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
  <polygon points="16,2 30,9 16,16 2,9" fill="#6fb94f"/>
  <polygon points="16,2 23,5.5 16,9 9,5.5" fill="#82cc60"/>
  <polygon points="2,9 16,16 16,30 2,23" fill="#8a603e"/>
  <polygon points="2,9 16,16 16,20 12,18 10,20 6,17 2,14" fill="#5da642"/>
  <polygon points="30,9 16,16 16,30 30,23" fill="#6f4b2f"/>
  <polygon points="30,9 16,16 16,20 20,18 22,19 26,16 30,14" fill="#498732"/>
</svg>`;

const heartSvg = (state: 'full' | 'half' | 'empty'): string => {
  const fillLeft = state === 'full' || state === 'half' ? '#ef4444' : '#303236';
  const fillRight = state === 'full' ? '#ef4444' : '#303236';
  const shine = state === 'empty' ? 'none' : '#ffa8a8';
  return `<svg class="vital-svg" viewBox="0 0 9 9" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
    <path d="M1 1h2v1h2V1h2v1h1v3H7v1H6v1H5v1H4V7H3V6H2V5H1V2h0z" fill="#111"/>
    <path d="M2 2h1v1h1v4H3V6H2V5H2V2z" fill="${fillLeft}"/>
    <path d="M4 3h1V2h2v3H6v1H5v1H4V3z" fill="${fillRight}"/>
    <rect x="2" y="2" width="1" height="1" fill="${shine}"/>
  </svg>`;
};

const foodSvg = (state: 'full' | 'half' | 'empty'): string => {
  const fill = state === 'full' ? '#d97a2b' : state === 'half' ? '#9e5a24' : '#303236';
  const hi = state === 'empty' ? 'none' : '#f7b963';
  return `<svg class="vital-svg" viewBox="0 0 9 9" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
    <path d="M4 1h3v1h1v3H7v1H5v1H4v1H2V7H1V6h1V5h1V4h1V2h0z" fill="#111"/>
    <rect x="4" y="2" width="3" height="3" fill="${fill}"/>
    <rect x="3" y="3" width="2" height="2" fill="${fill}"/>
    <rect x="5" y="2" width="1" height="1" fill="${hi}"/>
    <rect x="2" y="6" width="1" height="1" fill="#e5dfd3"/>
  </svg>`;
};

export class UIManager {
  private worlds: WorldMetadata[] = [];
  private settings: GameSettings;
  private mode: UIMode = 'title';
  private activeFurnace: FurnaceState | null = null;
  private selectedInvSlot: number | null = null;
  private toastEl: HTMLElement | null = null;
  private toastTimer: number | null = null;

  private f3El: HTMLElement | null = null;
  private hurtEl: HTMLElement | null = null;
  private underwaterEl: HTMLElement | null = null;
  private heartsEl: HTMLElement | null = null;
  private hungerEl: HTMLElement | null = null;
  private vitalsWrap: HTMLElement | null = null;
  private itemLabelEl: HTMLElement | null = null;
  private targetLabelEl: HTMLElement | null = null;
  private shaderPillEl: HTMLElement | null = null;
  private itemLabelTimer: number | null = null;
  private hotbarSlotEls: HTMLButtonElement[] = [];
  private sneakBtnEl: HTMLElement | null = null;
  private flyDownBtnEl: HTMLElement | null = null;
  private breakRingEl: SVGElement | null = null;
  private breakCircleEl: SVGCircleElement | null = null;
  private lastHotbarKey = '';
  private lastHealth = -1;
  private lastHunger = -1;
  private lastSwitchSeq = -1;
  private lastTargetLabel = '';
  private lastMode: GameMode = 'survival';

  constructor(
    private readonly root: HTMLElement,
    private readonly game: VoxelCraftGame,
  ) {
    this.settings = game.getSettings();
    this.render();
  }

  setWorlds(worlds: WorldMetadata[]): void {
    this.worlds = worlds;
    if (this.mode === 'title') this.render();
  }

  setSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    if (this.f3El) {
      this.f3El.style.display = this.settings.showF3 ? 'block' : 'none';
    }
    if (this.shaderPillEl) {
      this.shaderPillEl.classList.toggle('active', this.settings.shadersEnabled);
      this.shaderPillEl.textContent = this.settings.shadersEnabled ? 'Shaders: ON' : 'Shaders: OFF';
    }
    if (this.mode === 'settings' || this.mode === 'playing') {
      this.render();
    }
  }

  setMode(mode: UIMode): void {
    this.mode = mode;
    this.selectedInvSlot = null;
    if (mode !== 'furnace') this.activeFurnace = null;
    this.render();
  }

  openFurnace(state: FurnaceState): void {
    this.activeFurnace = state;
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
    }, 2200);
  }

  updateHud(snap: HudSnapshot): void {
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

    if (this.hurtEl) {
      this.hurtEl.style.opacity = snap.hurtFlash > 0 ? String(Math.min(1, snap.hurtFlash * 2.5)) : '0';
    }
    if (this.underwaterEl) {
      this.underwaterEl.style.opacity = snap.underwater ? '1' : '0';
    }
    if (this.targetLabelEl && snap.targetLabel !== this.lastTargetLabel) {
      this.lastTargetLabel = snap.targetLabel;
      this.targetLabelEl.textContent = snap.targetLabel;
      this.targetLabelEl.style.opacity = snap.targetLabel ? '1' : '0';
    }

    if (this.f3El && this.settings.showF3) {
      const hr = Math.floor(((snap.dayTime + 0.25) % 1) * 24);
      const min = Math.floor((((snap.dayTime + 0.25) % 1) * 24 - hr) * 60);
      const clock = `${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      this.f3El.innerHTML =
        `<b>VoxelCraft v2.0</b> ${snap.fps} FPS | Chunks: ${snap.chunksLoaded}<br>` +
        `XYZ: ${snap.x.toFixed(1)} / ${snap.y.toFixed(1)} / ${snap.z.toFixed(1)}<br>` +
        `Biome: ${snap.biome} | Time: ${clock}<br>` +
        `Light: Sky ${snap.skyLight} / Blk ${snap.blockLight}${snap.flying ? ' | FLY' : ''}${snap.sneaking ? ' | SNEAK' : ''}`;
    }

    if (this.vitalsWrap) {
      this.vitalsWrap.style.display = snap.mode === 'survival' ? 'flex' : 'none';
    }
    if (snap.mode !== this.lastMode || snap.health !== this.lastHealth) {
      this.lastHealth = snap.health;
      if (this.heartsEl) {
        let html = '';
        for (let i = 0; i < 10; i++) {
          const st = snap.health >= (i + 1) * 2 ? 'full' : snap.health === i * 2 + 1 ? 'half' : 'empty';
          html += heartSvg(st);
        }
        this.heartsEl.innerHTML = html;
      }
    }
    if (snap.mode !== this.lastMode || snap.hunger !== this.lastHunger) {
      this.lastHunger = snap.hunger;
      if (this.hungerEl) {
        let html = '';
        for (let i = 0; i < 10; i++) {
          const st = snap.hunger >= (i + 1) * 2 ? 'full' : snap.hunger === i * 2 + 1 ? 'half' : 'empty';
          html += foodSvg(st);
        }
        this.hungerEl.innerHTML = html;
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

    const hbKey =
      snap.selectedHotbar +
      '|' +
      snap.inventory
        .slice(0, 9)
        .map((s) => (s ? `${s.id}:${s.count}:${s.durability ?? ''}` : ''))
        .join(',');
    if (hbKey !== this.lastHotbarKey) {
      this.lastHotbarKey = hbKey;
      for (let i = 0; i < 9; i++) {
        const el = this.hotbarSlotEls[i];
        if (!el) continue;
        el.classList.toggle('selected', i === snap.selectedHotbar);
        this.renderSlotContents(el, snap.inventory[i]);
      }
    }

    if (this.sneakBtnEl) {
      this.sneakBtnEl.classList.toggle('active', snap.sneaking);
    }
    if (this.flyDownBtnEl) {
      this.flyDownBtnEl.style.display = snap.flying ? 'flex' : 'none';
    }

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
    if (!slot) {
      el.innerHTML = '';
      el.title = 'Empty';
      return;
    }
    const def = getItemDef(slot.id);
    const url = this.game.atlas.iconDataUrl(slot.id);
    let extra = '';
    if (slot.count > 1) {
      extra += `<span class="slot-count">${slot.count}</span>`;
    }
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
    this.lastHotbarKey = '';
    this.lastHealth = -1;
    this.lastHunger = -1;
    this.lastSwitchSeq = -1;

    switch (this.mode) {
      case 'title': this.renderTitle(); break;
      case 'playing': this.renderPlayingHud(); break;
      case 'pause': this.renderPause(); break;
      case 'inventory': this.renderInventory(false); break;
      case 'crafting_table': this.renderInventory(true); break;
      case 'furnace': this.renderFurnace(); break;
      case 'creative': this.renderCreative(); break;
      case 'settings': this.renderSettings(); break;
    }
  }

  private renderTitle(): void {
    const screen = document.createElement('div');
    screen.className = 'vc-screen title-screen';
    screen.innerHTML = `
      <div class="vc-hero">
        <div class="vc-brand-row">
          ${GRASS_EMBLEM_SVG}
          <h1 class="vc-title-logo">VoxelCraft</h1>
        </div>
        <div class="vc-title-sub">
          <span>Vibrant Shaders Sandbox</span>
          <span class="vc-version-tag">v2.0 Web Demo</span>
        </div>
      </div>

      <div class="vc-panel">
        <div class="vc-panel-header">
          <h2 class="vc-panel-title">Your Worlds</h2>
          <div class="vc-row">
            <label class="vc-btn small" for="import-world-input">Import JSON</label>
            <input id="import-world-input" type="file" accept=".json,application/json" style="display:none" />
            <button id="btn-title-settings" class="vc-btn small">Settings</button>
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
          <button id="btn-create-world" class="vc-btn primary">Play New</button>
        </div>
      </div>

      <div class="vc-controls-strip">
        <span><b>Move</b> Joystick / WASD</span>
        <span><b>Sprint</b> Rim Push / Ctrl</span>
        <span><b>Place/Use</b> Tap / Right-Click</span>
        <span><b>Break</b> Hold / Left-Click</span>
        <span><b>Fly</b> Double-Tap ▲ / Space</span>
      </div>
    `;
    this.root.appendChild(screen);

    const listEl = screen.querySelector('#world-list')!;
    if (this.worlds.length === 0) {
      listEl.innerHTML = `<div class="muted-label" style="padding:12px;text-align:center;">No saved worlds yet — enter a name below and tap <b>Play New</b>!</div>`;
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
            <div class="vc-world-sub">Seed ${w.seed} • Last played ${new Date(w.updatedAt).toLocaleDateString()}</div>
          </div>
          <div class="vc-row">
            <button class="vc-btn primary small" data-play="${w.id}">Play</button>
            <button class="vc-btn small" data-export="${w.id}">Export</button>
            <button class="vc-btn danger small" data-del="${w.id}">Del</button>
          </div>
        `;
        row.querySelector('[data-play]')?.addEventListener('click', () => {
          void this.game.loadAndPlayWorld(w.id);
        });
        row.querySelector('[data-export]')?.addEventListener('click', async () => {
          const json = await this.game.exportWorld(w.id);
          if (!json) return;
          const blob = new Blob([json], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${w.name.replace(/[^a-z0-9_-]/gi, '_')}.voxelcraft.json`;
          a.click();
          URL.revokeObjectURL(url);
          this.showToast('Exported world JSON');
        });
        row.querySelector('[data-del]')?.addEventListener('click', () => {
          void this.game.deleteWorld(w.id);
        });
        listEl.appendChild(row);
      }
    }

    screen.querySelector('#btn-create-world')?.addEventListener('click', () => {
      const name = (screen.querySelector('#new-world-name') as HTMLInputElement).value;
      const seedRaw = (screen.querySelector('#new-world-seed') as HTMLInputElement).value;
      const seed = seedRaw ? Number(seedRaw) : Math.floor(Math.random() * 999999);
      const mode = (screen.querySelector('#new-world-mode') as HTMLSelectElement).value as GameMode;
      void this.game.createAndPlayWorld(name, seed, mode);
    });

    screen.querySelector('#btn-title-settings')?.addEventListener('click', () => {
      this.setMode('settings');
    });

    screen.querySelector('#import-world-input')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const txt = await file.text();
      await this.game.importWorld(txt);
    });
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

    const demoBar = document.createElement('div');
    demoBar.className = 'hud-demo-bar';
    const presets: Array<['dawn' | 'day' | 'golden' | 'night', string]> = [
      ['dawn', 'Dawn'],
      ['day', 'Day'],
      ['golden', 'Golden'],
      ['night', 'Night'],
    ];
    for (const [id, label] of presets) {
      const btn = document.createElement('button');
      btn.className = 'demo-pill';
      btn.textContent = label;
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.game.setDayTimePreset(id);
      });
      demoBar.appendChild(btn);
    }
    const shaderBtn = document.createElement('button');
    shaderBtn.className = `demo-pill ${this.settings.shadersEnabled ? 'active' : ''}`;
    shaderBtn.textContent = this.settings.shadersEnabled ? 'Shaders: ON' : 'Shaders: OFF';
    shaderBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.game.toggleShaders();
    });
    this.shaderPillEl = shaderBtn;
    demoBar.appendChild(shaderBtn);
    this.root.appendChild(demoBar);

    const f3 = document.createElement('div');
    f3.className = 'hud-f3';
    f3.style.display = this.settings.showF3 ? 'block' : 'none';
    this.f3El = f3;
    this.root.appendChild(f3);

    const topRight = document.createElement('div');
    topRight.className = 'hud-top-right';
    topRight.innerHTML = `
      <button id="btn-hud-f3" class="vc-btn small">F3</button>
      <button id="btn-hud-pause" class="vc-btn small">❚❚</button>
    `;
    topRight.querySelector('#btn-hud-f3')?.addEventListener('click', () => this.game.toggleF3());
    topRight.querySelector('#btn-hud-pause')?.addEventListener('click', () => this.game.handleBackAction());
    this.root.appendChild(topRight);

    const bc = document.createElement('div');
    bc.className = 'hud-bottom-center';

    const itemLabel = document.createElement('div');
    itemLabel.className = 'hud-item-label';
    this.itemLabelEl = itemLabel;
    bc.appendChild(itemLabel);

    const vitals = document.createElement('div');
    vitals.className = 'hud-vitals';
    this.heartsEl = document.createElement('div');
    this.heartsEl.className = 'hud-bar';
    this.hungerEl = document.createElement('div');
    this.hungerEl.className = 'hud-bar';
    vitals.appendChild(this.heartsEl);
    vitals.appendChild(this.hungerEl);
    this.vitalsWrap = vitals;
    bc.appendChild(vitals);

    const hb = document.createElement('div');
    hb.className = 'hud-hotbar';
    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('button');
      slot.className = 'inv-slot';
      slot.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.game.audio.unlock();
        this.game.selectHotbar(i);
      });
      this.hotbarSlotEls.push(slot);
      hb.appendChild(slot);
    }
    const more = document.createElement('button');
    more.className = 'hotbar-more-btn';
    more.textContent = '•••';
    more.title = 'Inventory / Crafting';
    more.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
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
        e.stopPropagation();
        e.preventDefault();
        const active = this.game.input.toggleSneak();
        sneakBtn.classList.toggle('active', active);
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
    bgC.setAttribute('cx', '29');
    bgC.setAttribute('cy', '29');
    bgC.setAttribute('r', '24');
    bgC.setAttribute('fill', 'none');
    bgC.setAttribute('stroke', 'rgba(0,0,0,0.45)');
    bgC.setAttribute('stroke-width', '5');
    const fgC = document.createElementNS(ns, 'circle');
    fgC.setAttribute('cx', '29');
    fgC.setAttribute('cy', '29');
    fgC.setAttribute('r', '24');
    fgC.setAttribute('fill', 'none');
    fgC.setAttribute('stroke', '#ffffff');
    fgC.setAttribute('stroke-width', '5');
    fgC.setAttribute('stroke-linecap', 'round');
    const circ = 2 * Math.PI * 24;
    fgC.setAttribute('stroke-dasharray', String(circ));
    fgC.setAttribute('stroke-dashoffset', String(circ));
    fgC.setAttribute('transform', 'rotate(-90 29 29)');
    svg.appendChild(bgC);
    svg.appendChild(fgC);
    this.breakRingEl = svg;
    this.breakCircleEl = fgC;
    this.root.appendChild(svg);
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
          <button id="btn-pause-respawn" class="vc-btn">Respawn at Spawn</button>
          <button id="btn-pause-save" class="vc-btn">Save World</button>
          <button id="btn-pause-quit" class="vc-btn danger">Save & Quit to Title</button>
        </div>
      </div>
    `;
    screen.querySelector('#btn-resume')?.addEventListener('click', () => this.game.setUiMode('playing'));
    screen.querySelector('#btn-pause-inv')?.addEventListener('click', () => this.game.toggleInventory());
    screen.querySelector('#btn-pause-settings')?.addEventListener('click', () => this.setMode('settings'));
    screen.querySelector('#btn-pause-respawn')?.addEventListener('click', () => {
      this.game.respawn();
      this.game.setUiMode('playing');
    });
    screen.querySelector('#btn-pause-save')?.addEventListener('click', async () => {
      await this.game.saveCurrentWorld();
      this.showToast('World saved!');
    });
    screen.querySelector('#btn-pause-quit')?.addEventListener('click', () => void this.game.returnToTitle());
    this.root.appendChild(screen);
  }

  private renderInventory(isTable: boolean): void {
    const inv = this.game.getInventory();
    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    screen.innerHTML = `
      <div class="vc-panel">
        <div class="vc-panel-header">
          <h2 class="vc-panel-title">${isTable ? 'Crafting Table (3×3)' : 'Inventory & Crafting (2×2)'}</h2>
          <button id="btn-close-inv" class="vc-btn small">Close</button>
        </div>
        <div class="inv-layout">
          <div>
            <div class="muted-label">ONE-TAP RECIPE BOOK</div>
            <div id="recipe-book" class="recipe-book"></div>
          </div>
          <div>
            <div class="muted-label">BACKPACK (tap two slots to swap/merge)</div>
            <div id="bag-grid" class="inv-grid" style="margin-bottom:10px;"></div>
            <div class="muted-label">HOTBAR</div>
            <div id="inv-hotbar-grid" class="inv-grid"></div>
          </div>
        </div>
      </div>
    `;
    screen.querySelector('#btn-close-inv')?.addEventListener('click', () => this.game.setUiMode('playing'));

    const rb = screen.querySelector('#recipe-book')!;
    const available = RECIPES.filter((r) => isTable || !r.requiresTable);
    available.sort((a, b) => Number(canCraftRecipe(inv, b, isTable)) - Number(canCraftRecipe(inv, a, isTable)));
    for (const r of available) {
      const ok = canCraftRecipe(inv, r, isTable);
      const btn = document.createElement('button');
      btn.className = `recipe-item ${ok ? 'craftable' : ''}`;
      btn.disabled = !ok;
      const needText = Array.from(getRecipeIngredients(r).entries())
        .map(([id, qty]) => `${qty}× ${getItemDef(id).name}`)
        .join(', ');
      btn.innerHTML = `
        <img src="${this.game.atlas.iconDataUrl(r.result.id)}" alt="${r.name}" />
        <div>
          <div><b>${r.name}</b> ${r.result.count > 1 ? `×${r.result.count}` : ''}</div>
          <div style="font-size:10px;opacity:0.85;">${needText}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        if (craftRecipeOnce(inv, r, isTable)) {
          this.game.audio.playCraft();
          this.showToast(`Crafted ${r.result.count}× ${r.name}`);
          this.renderInventory(isTable);
        }
      });
      rb.appendChild(btn);
    }

    const bindSlotGrid = (container: Element, startIdx: number, count: number) => {
      for (let i = startIdx; i < startIdx + count; i++) {
        const el = document.createElement('button');
        el.className = 'inv-slot';
        if (this.selectedInvSlot === i) el.classList.add('selected');
        this.renderSlotContents(el, inv[i]);
        el.addEventListener('click', () => {
          this.game.audio.playClick();
          if (this.selectedInvSlot === null) {
            if (inv[i]) {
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
              const room = getItemDef(a.id).maxStack - b.count;
              const move = Math.min(room, a.count);
              b.count += move;
              a.count -= move;
              if (a.count <= 0) inv[this.selectedInvSlot] = null;
            } else {
              inv[this.selectedInvSlot] = b;
              inv[i] = a;
            }
            this.selectedInvSlot = null;
            this.renderInventory(isTable);
          }
        });
        container.appendChild(el);
      }
    };
    bindSlotGrid(screen.querySelector('#bag-grid')!, 9, 27);
    bindSlotGrid(screen.querySelector('#inv-hotbar-grid')!, 0, 9);
    this.root.appendChild(screen);
  }

  private renderFurnace(): void {
    const f = this.game.getActiveFurnace();
    const inv = this.game.getInventory();
    if (!f) {
      this.game.setUiMode('playing');
      return;
    }

    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    screen.innerHTML = `
      <div class="vc-panel" style="max-width:560px;">
        <div class="vc-panel-header">
          <h2 class="vc-panel-title">Furnace</h2>
          <button id="btn-close-furnace" class="vc-btn small">Close</button>
        </div>
        <div class="furnace-layout">
          <div style="display:flex;flex-direction:column;gap:8px;align-items:center;">
            <div class="muted-label">INPUT</div>
            <button id="f-slot-in" class="inv-slot"></button>
            <div class="furnace-bar"><span id="furnace-burn-bar" style="width:${Math.round((f.burnTime / Math.max(1, f.burnTotal)) * 100)}%"></span></div>
            <div class="muted-label">FUEL</div>
            <button id="f-slot-fuel" class="inv-slot"></button>
          </div>
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
            <div class="muted-label">SMELTING</div>
            <div class="furnace-bar"><span id="furnace-cook-bar" style="background:#5ce64e;width:${Math.round((f.cookTime / 160) * 100)}%"></span></div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
            <div class="muted-label">OUTPUT</div>
            <button id="f-slot-out" class="inv-slot"></button>
          </div>
        </div>
        <div class="muted-label">TAP AN ITEM BELOW TO LOAD INTO FURNACE</div>
        <div id="furnace-inv-grid" class="inv-grid"></div>
      </div>
    `;

    screen.querySelector('#btn-close-furnace')?.addEventListener('click', () => this.game.handleBackAction());
    const inEl = screen.querySelector('#f-slot-in') as HTMLElement;
    const fuelEl = screen.querySelector('#f-slot-fuel') as HTMLElement;
    const outEl = screen.querySelector('#f-slot-out') as HTMLElement;
    this.renderSlotContents(inEl, f.input);
    this.renderSlotContents(fuelEl, f.fuel);
    this.renderSlotContents(outEl, f.output);

    const returnSlot = (slotKey: 'input' | 'fuel' | 'output') => {
      const s = f[slotKey];
      if (!s) return;
      for (let i = 0; i < inv.length; i++) {
        if (!inv[i]) {
          inv[i] = { ...s };
          f[slotKey] = null;
          this.game.audio.playClick();
          this.renderFurnace();
          return;
        }
      }
      this.showToast('Inventory full');
    };
    inEl.addEventListener('click', () => returnSlot('input'));
    fuelEl.addEventListener('click', () => returnSlot('fuel'));
    outEl.addEventListener('click', () => returnSlot('output'));

    const grid = screen.querySelector('#furnace-inv-grid')!;
    for (let i = 0; i < 36; i++) {
      const el = document.createElement('button');
      el.className = 'inv-slot';
      this.renderSlotContents(el, inv[i]);
      el.addEventListener('click', () => {
        const s = inv[i];
        if (!s) return;
        const def = getItemDef(s.id);
        if (SMELTING_RECIPES[s.id] && (!f.input || f.input.id === s.id)) {
          if (!f.input) f.input = { ...s };
          else f.input.count += s.count;
          inv[i] = null;
        } else if (def.fuelTicks && (!f.fuel || f.fuel.id === s.id)) {
          if (!f.fuel) f.fuel = { ...s };
          else f.fuel.count += s.count;
          inv[i] = null;
        } else {
          this.showToast('Not smeltable or fuel');
          return;
        }
        this.game.audio.playClick();
        this.renderFurnace();
      });
      grid.appendChild(el);
    }

    this.root.appendChild(screen);
  }

  private renderCreative(): void {
    const screen = document.createElement('div');
    screen.className = 'vc-screen';
    screen.innerHTML = `
      <div class="vc-panel">
        <div class="vc-panel-header">
          <h2 class="vc-panel-title">Creative Catalog (Tap to equip)</h2>
          <button id="btn-close-creative" class="vc-btn small">Close</button>
        </div>
        <div id="creative-grid" class="creative-grid"></div>
      </div>
    `;
    screen.querySelector('#btn-close-creative')?.addEventListener('click', () => this.game.setUiMode('playing'));
    const grid = screen.querySelector('#creative-grid')!;
    for (const id of CREATIVE_CATALOG) {
      const def = getItemDef(id);
      const btn = document.createElement('button');
      btn.className = 'inv-slot';
      btn.title = def.name;
      btn.innerHTML = `<img src="${this.game.atlas.iconDataUrl(id)}" alt="${def.name}" />`;
      btn.addEventListener('click', () => {
        this.game.giveCreativeItem(id);
        this.showToast(`Equipped ${def.name}`);
      });
      grid.appendChild(btn);
    }
    this.root.appendChild(screen);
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
            <input id="set-rd" type="range" min="3" max="8" step="1" value="${s.renderDistance}" />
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
            <span>Pixel Ratio Cap (Battery/FPS)</span>
            <select id="set-dpr" class="vc-select">
              <option value="1" ${s.pixelRatioCap === 1 ? 'selected' : ''}>1.0× (Fastest)</option>
              <option value="1.5" ${s.pixelRatioCap === 1.5 ? 'selected' : ''}>1.5× (Recommended)</option>
              <option value="2" ${s.pixelRatioCap === 2 ? 'selected' : ''}>2.0× (Sharpest)</option>
            </select>
          </label>
          <label class="setting-item vc-row"><input id="set-shaders" type="checkbox" ${s.shadersEnabled ? 'checked' : ''} /> Vibrant Shaders (sun/water/wind)</label>
          <label class="setting-item vc-row"><input id="set-fancy" type="checkbox" ${s.fancyLeaves ? 'checked' : ''} /> Fancy Leaves (cutout)</label>
          <label class="setting-item vc-row"><input id="set-autojump" type="checkbox" ${s.autoJump ? 'checked' : ''} /> Auto-Jump Ledges</label>
          <label class="setting-item vc-row"><input id="set-touch" type="checkbox" ${s.showTouchControls ? 'checked' : ''} /> Show Touch Controls</label>
          <label class="setting-item vc-row"><input id="set-invert" type="checkbox" ${s.invertY ? 'checked' : ''} /> Invert Look Y</label>
          <label class="setting-item vc-row"><input id="set-f3" type="checkbox" ${s.showF3 ? 'checked' : ''} /> Show F3 Debug Overlay</label>
        </div>
      </div>
    `;

    const commit = () => {
      this.settings = { ...s };
      this.game.applySettings(s, true);
    };
    const bindRange = (id: string, lblId: string, fn: (v: number) => string) => {
      const inp = screen.querySelector(`#${id}`) as HTMLInputElement;
      const lbl = screen.querySelector(`#${lblId}`)!;
      inp.addEventListener('input', () => {
        lbl.textContent = fn(Number(inp.value));
        commit();
      });
    };
    bindRange('set-rd', 'lbl-rd', (v) => { s.renderDistance = v; return String(v); });
    bindRange('set-sens', 'lbl-sens', (v) => { s.sensitivity = v; return v.toFixed(1); });
    bindRange('set-vol', 'lbl-vol', (v) => { s.volume = v; return String(Math.round(v * 100)); });
    (screen.querySelector('#set-dpr') as HTMLSelectElement).addEventListener('change', (e) => {
      s.pixelRatioCap = Number((e.target as HTMLSelectElement).value);
      commit();
    });
    const bindCheck = (id: string, fn: (v: boolean) => void) => {
      (screen.querySelector(`#${id}`) as HTMLInputElement).addEventListener('change', (e) => {
        fn((e.target as HTMLInputElement).checked);
        commit();
      });
    };
    bindCheck('set-shaders', (v) => { s.shadersEnabled = v; });
    bindCheck('set-fancy', (v) => { s.fancyLeaves = v; });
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
