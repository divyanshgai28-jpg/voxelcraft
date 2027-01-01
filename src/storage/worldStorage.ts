import {
  ChestState,
  ChunkDeltaEntry,
  DEFAULT_SETTINGS,
  FurnaceState,
  GameSettings,
  PlayerSaveState,
  WorldExportPayload,
  WorldMetadata,
} from '../types';

const DB_NAME = 'voxelcraft_db';
const DB_VERSION = 2;

const STORE_WORLDS = 'worlds';
const STORE_PLAYERS = 'players';
const STORE_DELTAS = 'deltas';
const STORE_FURNACES = 'furnaces';
const STORE_CHESTS = 'chests';
const STORE_SETTINGS = 'settings';

/**
 * Delta-only IndexedDB persistence (v2 adds persistent Chest storage):
 * Saves only world seed + sparse [localIdx, blockId] player edits per chunk,
 * keeping storage tiny and saves instantaneous on tablet WebView.
 */
export class WorldStorage {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_WORLDS)) {
          db.createObjectStore(STORE_WORLDS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_PLAYERS)) {
          db.createObjectStore(STORE_PLAYERS, { keyPath: 'worldId' });
        }
        if (!db.objectStoreNames.contains(STORE_DELTAS)) {
          const store = db.createObjectStore(STORE_DELTAS, { keyPath: ['worldId', 'key'] });
          store.createIndex('worldId', 'worldId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_FURNACES)) {
          const store = db.createObjectStore(STORE_FURNACES, { keyPath: ['worldId', 'key'] });
          store.createIndex('worldId', 'worldId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_CHESTS)) {
          const store = db.createObjectStore(STORE_CHESTS, { keyPath: ['worldId', 'key'] });
          store.createIndex('worldId', 'worldId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
          db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbPromise;
  }

  async loadSettings(): Promise<GameSettings> {
    try {
      const db = await this.open();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_SETTINGS, 'readonly');
        const req = tx.objectStore(STORE_SETTINGS).get('global');
        req.onsuccess = () => {
          resolve({ ...DEFAULT_SETTINGS, ...(req.result?.value ?? {}) });
        };
        req.onerror = () => resolve({ ...DEFAULT_SETTINGS });
      });
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  async saveSettings(settings: GameSettings): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readwrite');
      tx.objectStore(STORE_SETTINGS).put({ id: 'global', value: settings });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async listWorlds(): Promise<WorldMetadata[]> {
    const db = await this.open();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_WORLDS, 'readonly');
      const req = tx.objectStore(STORE_WORLDS).getAll();
      req.onsuccess = () => {
        const list = (req.result as WorldMetadata[]) ?? [];
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  }

  async saveWorldState(
    meta: WorldMetadata,
    player: PlayerSaveState,
    deltas: { key: string; edits: [number, number][] }[],
    furnaces: FurnaceState[],
    chests: ChestState[] = [],
  ): Promise<void> {
    const db = await this.open();
    meta.updatedAt = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_WORLDS, STORE_PLAYERS, STORE_DELTAS, STORE_FURNACES, STORE_CHESTS], 'readwrite');
      tx.objectStore(STORE_WORLDS).put(meta);
      tx.objectStore(STORE_PLAYERS).put({ worldId: meta.id, state: player });

      const deltaStore = tx.objectStore(STORE_DELTAS);
      for (const d of deltas) {
        if (d.edits.length > 0) {
          deltaStore.put({ worldId: meta.id, key: d.key, edits: d.edits } satisfies ChunkDeltaEntry);
        }
      }

      const fStore = tx.objectStore(STORE_FURNACES);
      for (const f of furnaces) {
        fStore.put({ worldId: meta.id, ...f });
      }
      const cStore = tx.objectStore(STORE_CHESTS);
      for (const c of chests) {
        cStore.put({ worldId: meta.id, ...c });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async loadWorldState(worldId: string): Promise<{
    meta: WorldMetadata;
    player: PlayerSaveState | null;
    deltas: { key: string; edits: [number, number][] }[];
    furnaces: FurnaceState[];
    chests: ChestState[];
  } | null> {
    const db = await this.open();
    const meta = await new Promise<WorldMetadata | undefined>((resolve) => {
      const tx = db.transaction(STORE_WORLDS, 'readonly');
      const req = tx.objectStore(STORE_WORLDS).get(worldId);
      req.onsuccess = () => resolve(req.result as WorldMetadata | undefined);
      req.onerror = () => resolve(undefined);
    });
    if (!meta) return null;

    const player = await new Promise<PlayerSaveState | null>((resolve) => {
      const tx = db.transaction(STORE_PLAYERS, 'readonly');
      const req = tx.objectStore(STORE_PLAYERS).get(worldId);
      req.onsuccess = () => resolve((req.result?.state as PlayerSaveState) ?? null);
      req.onerror = () => resolve(null);
    });

    const deltas = await new Promise<{ key: string; edits: [number, number][] }[]>((resolve) => {
      const tx = db.transaction(STORE_DELTAS, 'readonly');
      const idx = tx.objectStore(STORE_DELTAS).index('worldId');
      const req = idx.getAll(worldId);
      req.onsuccess = () => {
        const rows = (req.result as ChunkDeltaEntry[]) ?? [];
        resolve(rows.map((r) => ({ key: r.key, edits: r.edits })));
      };
      req.onerror = () => resolve([]);
    });

    const furnaces = await new Promise<FurnaceState[]>((resolve) => {
      const tx = db.transaction(STORE_FURNACES, 'readonly');
      const idx = tx.objectStore(STORE_FURNACES).index('worldId');
      const req = idx.getAll(worldId);
      req.onsuccess = () => {
        const rows = (req.result as Array<FurnaceState & { worldId: string }>) ?? [];
        resolve(rows.map(({ worldId: _, ...rest }) => rest));
      };
      req.onerror = () => resolve([]);
    });

    const chests = await new Promise<ChestState[]>((resolve) => {
      if (!db.objectStoreNames.contains(STORE_CHESTS)) { resolve([]); return; }
      const tx = db.transaction(STORE_CHESTS, 'readonly');
      const idx = tx.objectStore(STORE_CHESTS).index('worldId');
      const req = idx.getAll(worldId);
      req.onsuccess = () => {
        const rows = (req.result as Array<ChestState & { worldId: string }>) ?? [];
        resolve(rows.map(({ worldId: _, ...rest }) => rest));
      };
      req.onerror = () => resolve([]);
    });

    return { meta, player, deltas, furnaces, chests };
  }

  async deleteWorld(worldId: string): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_WORLDS, STORE_PLAYERS, STORE_DELTAS, STORE_FURNACES, STORE_CHESTS], 'readwrite');
      tx.objectStore(STORE_WORLDS).delete(worldId);
      tx.objectStore(STORE_PLAYERS).delete(worldId);

      const cleanIndex = (name: string) => {
        const idx = tx.objectStore(name).index('worldId');
        const req = idx.getAllKeys(worldId);
        req.onsuccess = () => {
          for (const k of req.result) {
            tx.objectStore(name).delete(k);
          }
        };
      };
      cleanIndex(STORE_DELTAS);
      cleanIndex(STORE_FURNACES);
      cleanIndex(STORE_CHESTS);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async exportWorldJson(worldId: string): Promise<string | null> {
    const data = await this.loadWorldState(worldId);
    if (!data || !data.player) return null;
    const payload: WorldExportPayload = {
      format: 'voxelcraft-world-v1',
      meta: data.meta,
      player: data.player,
      chunks: data.deltas,
      furnaces: data.furnaces,
      chests: data.chests,
    };
    return JSON.stringify(payload);
  }

  async importWorldJson(raw: string): Promise<WorldMetadata> {
    const parsed = JSON.parse(raw) as WorldExportPayload;
    if (parsed.format !== 'voxelcraft-world-v1' || !parsed.meta || !parsed.player) {
      throw new Error('Invalid VoxelCraft world JSON file');
    }
    const importedMeta: WorldMetadata = {
      ...parsed.meta,
      id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: `${parsed.meta.name} (Imported)`,
      updatedAt: Date.now(),
    };
    await this.saveWorldState(importedMeta, parsed.player, parsed.chunks ?? [], parsed.furnaces ?? [], parsed.chests ?? []);
    return importedMeta;
  }
}
