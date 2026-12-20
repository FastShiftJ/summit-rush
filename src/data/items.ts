export type ItemId =
  | 'berry_red' | 'berry_blue' | 'berry_yellow'
  | 'mush_white' | 'mush_brown' | 'mush_purple' | 'mush_orange'
  | 'bar' | 'can' | 'marshmallow' | 'marshmallow_roasted'
  | 'rope' | 'piton' | 'rope_launcher' | 'chalk'
  | 'bandage' | 'medkit' | 'antidote' | 'heatpack'
  | 'torch' | 'compass' | 'binoculars' | 'flare' | 'totem';

export type ItemCat = 'food' | 'climb' | 'heal' | 'tool';
export interface ItemDef { id: ItemId; name: string; icon: string; color: number; cat: ItemCat; desc: string }

export const ITEMS: Record<ItemId, ItemDef> = {
  berry_red:    { id: 'berry_red',    name: 'Rote Beeren',   icon: '🍒', color: 0xd8323c, cat: 'food', desc: 'Wirkung unbekannt – ausprobieren auf eigene Gefahr.' },
  berry_blue:   { id: 'berry_blue',   name: 'Blaue Beeren',  icon: '🫐', color: 0x3b5bdb, cat: 'food', desc: 'Wirkung unbekannt – ausprobieren auf eigene Gefahr.' },
  berry_yellow: { id: 'berry_yellow', name: 'Gelbe Beeren',  icon: '🍋', color: 0xf2c230, cat: 'food', desc: 'Wirkung unbekannt – ausprobieren auf eigene Gefahr.' },
  mush_white:   { id: 'mush_white',   name: 'Weißer Pilz',   icon: '🍄', color: 0xeeeeee, cat: 'food', desc: 'Wirkung pro Welt zufällig.' },
  mush_brown:   { id: 'mush_brown',   name: 'Brauner Pilz',  icon: '🍄', color: 0x8d5a2b, cat: 'food', desc: 'Wirkung pro Welt zufällig.' },
  mush_purple:  { id: 'mush_purple',  name: 'Lila Pilz',     icon: '🍄', color: 0x8e44ad, cat: 'food', desc: 'Wirkung pro Welt zufällig.' },
  mush_orange:  { id: 'mush_orange',  name: 'Oranger Pilz',  icon: '🍄', color: 0xf08a24, cat: 'food', desc: 'Wirkung pro Welt zufällig.' },
  bar:          { id: 'bar',          name: 'Müsliriegel',   icon: '🍫', color: 0x9c6b3c, cat: 'food', desc: 'Senkt Hunger deutlich.' },
  can:          { id: 'can',          name: 'Konserve',      icon: '🥫', color: 0xb8bcc4, cat: 'food', desc: 'Sättigt stark.' },
  marshmallow:  { id: 'marshmallow',  name: 'Marshmallow',   icon: '☁️', color: 0xfff1f5, cat: 'food', desc: 'Am Lagerfeuer rösten (Rechtsklick halten).' },
  marshmallow_roasted: { id: 'marshmallow_roasted', name: 'Gerösteter Marshmallow', icon: '🍡', color: 0xc98a4a, cat: 'food', desc: 'Sättigt und wärmt.' },
  rope:         { id: 'rope',         name: 'Seil',          icon: '🪢', color: 0xc9a56b, cat: 'climb', desc: 'An einer Kante befestigen – alle können hochklettern.' },
  piton:        { id: 'piton',        name: 'Kletterhaken',  icon: '📌', color: 0x9aa3ad, cat: 'climb', desc: 'In die Wand schlagen: sicherer Griff ohne Ausdauerverbrauch.' },
  rope_launcher:{ id: 'rope_launcher',name: 'Seilwerfer',    icon: '🔫', color: 0xd9531e, cat: 'climb', desc: 'Schießt ein Seil an eine ferne Felswand.' },
  chalk:        { id: 'chalk',        name: 'Kreide',        icon: '🤍', color: 0xf4f4f4, cat: 'climb', desc: 'Weniger Ausdauerverbrauch für kurze Zeit.' },
  bandage:      { id: 'bandage',      name: 'Verband',       icon: '🩹', color: 0xf3e3c8, cat: 'heal', desc: 'Heilt leichte Verletzungen. Auch an Mitspielern.' },
  medkit:       { id: 'medkit',       name: 'Erste-Hilfe-Kit', icon: '🧰', color: 0xe23b3b, cat: 'heal', desc: 'Heilt Verletzungen stark. Auch an Mitspielern.' },
  antidote:     { id: 'antidote',     name: 'Gegenmittel',   icon: '🧪', color: 0x35c98a, cat: 'heal', desc: 'Heilt Vergiftung vollständig.' },
  heatpack:     { id: 'heatpack',     name: 'Wärmepack',     icon: '🔥', color: 0xff7a2f, cat: 'heal', desc: 'Senkt Kälte.' },
  torch:        { id: 'torch',        name: 'Fackel',        icon: '🔦', color: 0x8a5a2b, cat: 'tool', desc: 'Leuchtet und wärmt leicht (Rechtsklick an/aus).' },
  compass:      { id: 'compass',      name: 'Kompass',       icon: '🧭', color: 0xcfa43b, cat: 'tool', desc: 'In der Hand: zeigt den Weg zum nächsten Lagerfeuer.' },
  binoculars:   { id: 'binoculars',   name: 'Fernglas',      icon: '🔭', color: 0x2d3340, cat: 'tool', desc: 'Rechtsklick halten zum Zoomen.' },
  flare:        { id: 'flare',        name: 'Signalfackel',  icon: '🚨', color: 0xff2d2d, cat: 'tool', desc: 'Nur am Gipfel sinnvoll: zünden = Rettung!' },
  totem:        { id: 'totem',        name: 'Wiederbelebungs-Totem', icon: '🗿', color: 0xf5c451, cat: 'heal', desc: 'Holt einen toten Mitspieler in deiner Nähe zurück.' },
};

export interface LootEntry { id: ItemId; w: number }
/** Loot-Tabellen pro Biom (0 Strand … 4 Gipfel). */
export const LOOT: LootEntry[][] = [
  [ { id: 'bar', w: 5 }, { id: 'can', w: 3 }, { id: 'marshmallow', w: 3 }, { id: 'bandage', w: 3 }, { id: 'rope', w: 3 }, { id: 'chalk', w: 3 }, { id: 'piton', w: 3 }, { id: 'berry_red', w: 2 }, { id: 'berry_blue', w: 2 }, { id: 'berry_yellow', w: 2 }, { id: 'torch', w: 1 }, { id: 'compass', w: 1 } ],
  [ { id: 'bar', w: 4 }, { id: 'can', w: 3 }, { id: 'marshmallow', w: 3 }, { id: 'bandage', w: 3 }, { id: 'medkit', w: 1 }, { id: 'antidote', w: 2 }, { id: 'rope', w: 4 }, { id: 'piton', w: 4 }, { id: 'chalk', w: 3 }, { id: 'rope_launcher', w: 1 }, { id: 'mush_white', w: 1 }, { id: 'mush_brown', w: 1 }, { id: 'binoculars', w: 1 }, { id: 'compass', w: 1 }, { id: 'torch', w: 1 } ],
  [ { id: 'bar', w: 3 }, { id: 'can', w: 3 }, { id: 'heatpack', w: 5 }, { id: 'bandage', w: 3 }, { id: 'medkit', w: 2 }, { id: 'rope', w: 3 }, { id: 'piton', w: 4 }, { id: 'chalk', w: 3 }, { id: 'rope_launcher', w: 2 }, { id: 'torch', w: 2 }, { id: 'totem', w: 1 }, { id: 'antidote', w: 1 } ],
  [ { id: 'can', w: 3 }, { id: 'bar', w: 2 }, { id: 'antidote', w: 3 }, { id: 'medkit', w: 3 }, { id: 'bandage', w: 3 }, { id: 'rope', w: 3 }, { id: 'piton', w: 3 }, { id: 'chalk', w: 3 }, { id: 'rope_launcher', w: 2 }, { id: 'totem', w: 1 }, { id: 'binoculars', w: 1 } ],
  [ { id: 'can', w: 3 }, { id: 'medkit', w: 3 }, { id: 'heatpack', w: 3 }, { id: 'bandage', w: 3 }, { id: 'rope', w: 2 }, { id: 'piton', w: 3 }, { id: 'chalk', w: 3 }, { id: 'flare', w: 2 }, { id: 'totem', w: 1 } ],
];

export const BERRIES: ItemId[] = ['berry_red', 'berry_blue', 'berry_yellow'];
export const MUSHROOMS: ItemId[] = ['mush_white', 'mush_brown', 'mush_purple', 'mush_orange'];

/** Wirkung (pro Seed zufällig zugeordnet). Werte sind Anteile der Ausdauerleiste. */
export interface FoodEffect { label: string; hunger?: number; injury?: number; cold?: number; poison?: number; heat?: number; drowsy?: number; energy?: number }
export const BERRY_EFFECTS: FoodEffect[] = [
  { label: 'nahrhaft', hunger: -0.1 },
  { label: 'giftig', poison: 0.24, hunger: -0.03 },
  { label: 'wärmend', cold: -0.14, hunger: -0.05 },
];
export const MUSHROOM_EFFECTS: FoodEffect[] = [
  { label: 'heilend', injury: -0.2, hunger: -0.03 },
  { label: 'giftig', poison: 0.32 },
  { label: 'schläfrig', drowsy: 0.3, hunger: -0.1 },
  { label: 'kühlend', heat: -0.28 },
  { label: 'sättigend', hunger: -0.17 },
  { label: 'energiegeladen', energy: 1, hunger: -0.03 },
  { label: 'erhitzend', heat: 0.22, cold: -0.1 },
];
export const FIXED_FOOD: Partial<Record<ItemId, FoodEffect>> = {
  bar: { label: 'Riegel', hunger: -0.26 },
  can: { label: 'Konserve', hunger: -0.42 },
  marshmallow: { label: 'roh', hunger: -0.05 },
  marshmallow_roasted: { label: 'geröstet', hunger: -0.16, cold: -0.12 },
};
