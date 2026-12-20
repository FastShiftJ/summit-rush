export interface AchDef { id: string; icon: string; name: string; desc: string }
export const ACH: AchDef[] = [
  { id: 'first', icon: '🥾', name: 'Erste Schritte', desc: 'Starte deine erste Expedition.' },
  { id: 'camp1', icon: '🔥', name: 'Lagerfeuer I', desc: 'Zünde das erste Lagerfeuer an.' },
  { id: 'camp2', icon: '🔥', name: 'Lagerfeuer II', desc: 'Zünde das zweite Lagerfeuer an.' },
  { id: 'camp3', icon: '🔥', name: 'Lagerfeuer III', desc: 'Zünde das dritte Lagerfeuer an.' },
  { id: 'camp4', icon: '🔥', name: 'Lagerfeuer IV', desc: 'Zünde das vierte Lagerfeuer an.' },
  { id: 'summit', icon: '🏔️', name: 'Gipfelstürmer', desc: 'Erreiche den Gipfel und zünde die Signalfackel.' },
  { id: 'solo', icon: '🧗', name: 'Einzelkämpfer', desc: 'Gewinne eine Runde allein.' },
  { id: 'team', icon: '🤝', name: 'Seilschaft', desc: 'Gewinne eine Runde mit mindestens einem Mitspieler.' },
  { id: 'speed', icon: '⚡', name: 'Blitzaufstieg', desc: 'Erreiche den Gipfel in unter 20 Minuten.' },
  { id: 'clean', icon: '🕊️', name: 'Standfest', desc: 'Gewinne ohne einen einzigen schweren Sturz.' },
  { id: 'poison', icon: '☠️', name: 'Kostprobe', desc: 'Iss etwas Giftiges.' },
  { id: 'savior', icon: '❤️‍🩹', name: 'Lebensretter', desc: 'Belebe einen Mitspieler wieder.' },
  { id: 'rope', icon: '🪢', name: 'Seilmeister', desc: 'Befestige ein Seil an einer Kante.' },
  { id: 'h100', icon: '📈', name: 'Höhenrausch', desc: 'Erreiche 100 m Höhe.' },
  { id: 'h200', icon: '🚀', name: 'Dünne Luft', desc: 'Erreiche 200 m Höhe.' },
  { id: 'ko', icon: '😵', name: 'Beinahe', desc: 'Wache nach einer Ohnmacht wieder auf.' },
  { id: 'gourmet', icon: '🍽️', name: 'Feinschmecker', desc: 'Iss 10 Dinge in einer Runde.' },
  { id: 'roast', icon: '🍡', name: 'Marshmallow-Meister', desc: 'Röste einen Marshmallow am Lagerfeuer.' },
];
const KEY = 'summitrush.ach.v1';
export function loadAch(): Record<string, number> { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
export function unlockAch(id: string): AchDef | null {
  const a = loadAch(); if (a[id]) return null;
  a[id] = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* ignore */ }
  return ACH.find((x) => x.id === id) || null;
}
const BEST = 'summitrush.best.v1';
export function loadBest(): { time?: number; height?: number } { try { return JSON.parse(localStorage.getItem(BEST) || '{}'); } catch { return {}; } }
export function saveBest(time: number, height: number) {
  const b = loadBest(); let ch = false;
  if (!b.time || time < b.time) { b.time = time; ch = true; }
  if (!b.height || height > b.height) { b.height = height; ch = true; }
  if (ch) try { localStorage.setItem(BEST, JSON.stringify(b)); } catch { /* ignore */ }
}
