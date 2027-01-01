import './styles.css';
import { App } from '@capacitor/app';
import { VoxelCraftGame } from './game/game';
import { UIManager } from './ui/uiManager';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-layer') as HTMLDivElement;

let ui: UIManager;

const game = new VoxelCraftGame(canvas, {
  onHudUpdate: (snap) => ui?.updateHud(snap),
  onModeChange: (mode) => ui?.setMode(mode),
  onOpenFurnace: (state) => ui?.openFurnace(state),
  onOpenChest: (state) => ui?.openChest(state),
  onToast: (msg) => ui?.showToast(msg),
  onWorldListReady: (worlds) => ui?.setWorlds(worlds),
  onSettingsLoaded: (settings) => ui?.setSettings(settings),
});

ui = new UIManager(uiRoot, game);

// Android hardware/gesture Back button & pause auto-save via @capacitor/app
void App.addListener('backButton', () => {
  const handled = game.handleBackAction();
  if (!handled) {
    void App.minimizeApp();
  }
});

void App.addListener('appStateChange', ({ isActive }) => {
  if (!isActive) {
    void game.saveCurrentWorld();
  }
});

// Expose debug handle on window for automated verification
(window as unknown as { __voxelcraft?: VoxelCraftGame }).__voxelcraft = game;
