import { ItemId } from '../data/items';

/** 3 Hotbar-Slots (0–2) + Rucksack (3–6). */
export class Inventory {
  slots: (ItemId | null)[] = [null, null, null, null, null, null, null];
  sel = 0;
  static readonly HOT = 3;
  static readonly SIZE = 7;
  get held(): ItemId | null { return this.slots[this.sel]; }
  add(id: ItemId): number {
    for (let i = 0; i < Inventory.SIZE; i++) if (!this.slots[i]) { this.slots[i] = id; return i; }
    return -1;
  }
  hasRoom() { return this.slots.some((s) => !s); }
  removeAt(i: number): ItemId | null { const t = this.slots[i]; this.slots[i] = null; return t; }
  swap(a: number, b: number) { [this.slots[a], this.slots[b]] = [this.slots[b], this.slots[a]]; }
  packCount() { let n = 0; for (let i = Inventory.HOT; i < Inventory.SIZE; i++) if (this.slots[i]) n++; return n; }
  has(id: ItemId) { return this.slots.includes(id); }
  all(): ItemId[] { return this.slots.filter(Boolean) as ItemId[]; }
  clear() { this.slots.fill(null); }
  select(i: number) { this.sel = ((i % Inventory.HOT) + Inventory.HOT) % Inventory.HOT; }
}
