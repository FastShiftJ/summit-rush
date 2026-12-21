/** Zentrale Balancing-Werte für Summit Rush. */
export const BAL = {
  world: {
    chunk: 32,                // Chunk-Kantenlänge (m)
    maxDisp: 2.1,             // max. 3D-Noise-Verschiebung der Wand (m)
    biomeHeights: [3, 40, 112, 190, 266, 322], // Start/Ende der 5 Biome (Höhe in m)
    wallsPerBiome: [2, 3, 4, 4, 3],
    shelfWidth: 14, ledgeWidth: [3.6, 5.4], wallWidth: [5, 7], beachWidth: 38, domeRadius: 14,
    seaFloor: -6,
  },
  quality: { // Zellen pro Chunk-Kante, Schatten, Pixel-Ratio, Sichtweite
    low:    { cells: 12, shadows: false, pixelRatio: 0.75, far: 170, particles: 0.4 },
    medium: { cells: 18, shadows: true,  pixelRatio: 1,    far: 230, particles: 0.7 },
    high:   { cells: 24, shadows: true,  pixelRatio: 1.5,  far: 300, particles: 1.0 },
    ultra:  { cells: 32, shadows: true,  pixelRatio: 2,    far: 380, particles: 1.4 },
  },
  player: {
    radius: 0.35, height: 1.8, eye: 1.62,
    walk: 4.2, sprint: 7.4, crouch: 2.0, swim: 2.6,
    jump: 7.0, gravity: 20, accelGround: 38, accelAir: 5,
    slopeLimitDeg: 50, throwSpeed: 9, reach: 3.0, swimDepth: 0.9,
  },
  climb: {
    speed: 1.75, hangDist: 0.46, grabProbe: 0.62, leapSpeed: 7.4, leapSide: 3.2,
    regrabDelay: 0.14, iceSlide: 0.9, crumbleChance: 0.07, ropeSpeed: 2.2, ropeLen: 28, launcherLen: 22,
    launcherRange: 38, edgeSearch: 3.2, pitonReach: 1.4, chalkTime: 70, pullStrength: 1.5, handReach: 3.2,
  },
  stamina: {
    max: 100,
    hang: 2.4, move: 5.2, sprint: 5, leap: 24,       // Verbrauch pro Sekunde / pro Sprung
    regenStand: 16, regenSit: 26, regenDelay: 0.8,
    iceMult: 1.7, vineMult: 0.55, crumblyMult: 1.15, overhangMult: 1.3, ropeMult: 0.45, chalkMult: 0.55,
    stormMult: 1.35, drowsyMult: 1.3, pullFree: true,
  },
  fall: {
    safe: 4.5, perMeter: 0.032, ragdoll: 26, death: 58, waterSafe: true,
    koSeconds: 100,        // so lange kann man ohnmächtig sein, bevor man stirbt
    reviveSeconds: 3.2, reviveRestore: 0.35,
  },
  status: {
    hungerRate: 0.00085, hungerCap: 0.8,
    coldBase: [0, 0.0004, 0.0042, 0, 0.0065], // pro Biom (Anstieg/s)
    coldNight: 0.0022, coldStorm: 0.0075, coldDecayWarm: 0.004, coldFire: 0.12, coldCap: 0.9,
    heatVolcano: 0.0055, heatDecay: 0.008, heatWater: 0.09, heatLava: 0.08, heatCap: 0.9,
    poisonDecay: 0.0035, drowsyDecay: 0.006, injuryFire: 0.012,
    lavaBurnInjury: 0.18,
  },
  time: { dayLength: 660, startTime: 0.28, stormPeriod: 210 },
  camp: { gatherRadius: 17, fireRadius: 7, roastTime: 3.5 },
  net: { sendHz: 20, interpDelay: 0.11, maxPlayers: 4, peerPrefix: 'summitrush-' },
  items: { pickupRange: 2.6, settleTime: 7, openTime: 1.1 },
};
export type Quality = keyof typeof BAL.quality;
