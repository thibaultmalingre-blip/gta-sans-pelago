/**
 * save.ts — sauvegarde locale (position, argent, réglages).
 * Stockage navigateur : ne se synchronise pas entre appareils.
 */

import { GameSettings } from "./config";
import { storage } from "./storage";

export interface SaveGame {
  version: 1;
  x: number;
  z: number;
  rotY: number;
  money: number;
  playedSeconds: number;
}

const SAVE_KEY = "sanpelago.save";
const SETTINGS_KEY = "sanpelago.settings";

export const saveGame = {
  has(): boolean {
    return storage.get<SaveGame | null>(SAVE_KEY, null) !== null;
  },
  load(): SaveGame | null {
    const s = storage.get<SaveGame | null>(SAVE_KEY, null);
    if (!s || s.version !== 1) return null;
    return s;
  },
  write(s: SaveGame): void {
    storage.set(SAVE_KEY, s);
  },
  clear(): void {
    storage.remove(SAVE_KEY);
  },
};

export const settingsStore = {
  load(): Partial<GameSettings> | null {
    return storage.get<Partial<GameSettings> | null>(SETTINGS_KEY, null);
  },
  write(s: GameSettings): void {
    storage.set(SETTINGS_KEY, s);
  },
};
