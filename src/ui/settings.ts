import { Quality } from '../data/balance';
export interface Settings { quality: Quality; sens: number; fov: number; volume: number; showControls: boolean; thirdPerson: boolean; name: string; color: number }
const KEY = 'summitrush.settings.v1';
export const defaults: Settings = { quality: 'medium', sens: 1, fov: 75, volume: 0.7, showControls: true, thirdPerson: false, name: '', color: 0xff8a1f };
export function loadSettings(): Settings {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...defaults }; }
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }
