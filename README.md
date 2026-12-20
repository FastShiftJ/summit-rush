# ⛰️ Summit Rush

**3D-Koop-Kletterspiel im Browser** von **Fast-Shift_J Studios** – inspiriert von *PEAK*.
1–4 Spieler erklimmen gemeinsam einen **zufällig generierten Berg** auf einer Insel und müssen dabei überleben.
Rein statisch (Cloudflare Pages), keine Anmeldung, kein eigener Server – Multiplayer läuft per WebRTC (PeerJS).

## Starten

```bash
npm install
npm run dev        # Entwicklungsserver
npm run build      # Typecheck + statischer Build nach dist/
npm run preview    # Build lokal ansehen
```

### Touch
Auf Touch-Geräten erscheint automatisch eine Touch-Steuerung (Joystick links, Wischen rechts = Umsehen, Buttons für Greifen, Sprung, Nutzen, E, Q, G, C, F).
Getestet per Emulation: `node scripts/touch.mjs`.

### Deployment auf Cloudflare Pages
Build command: `npm run build` · Output directory: `dist` · Node ≥ 20. Es gibt keinen Server-Code; `public/_headers` setzt nur Cache-Header.

## Steuerung
| Taste | Aktion |
|---|---|
| WASD / Maus | Laufen / Umsehen (beim Klettern: hoch, runter, seitlich) |
| Shift | Sprinten (kostet Ausdauer) |
| Leertaste | Springen · beim Klettern **Hechtsprung** nach oben (viel Ausdauer) |
| Linksklick halten | Greifen / Klettern / am Seil hängen |
| Rechtsklick | Item benutzen (halten: Fernglas, Marshmallow rösten) |
| E | Aufheben · Gepäck öffnen · Lagerfeuer anzünden · (halten) Mitspieler wiederbeleben |
| Q / G | Item werfen / einem Mitspieler geben |
| F (halten) | Hand reichen – Mitspieler am Fels klettert fast ohne Ausdauerverbrauch hoch |
| 1–3, Mausrad | Slot wählen · **B** Rucksack · **C** sitzen · **V** Ego/Third-Person · **Tab** Mitspieler · **Esc** Pause |

## Spielprinzip
* **Eine Ausdauerleiste.** Statuseffekte füllen sie von rechts in Farbsegmenten und verkleinern die nutzbare Ausdauer:
  🩸 Verletzung (Sturz, Lava) · 🍖 Hunger · ❄️ Kälte (Alpin, Nacht, Sturm) · ☠️ Vergiftung · 🔥 Hitze (Vulkan) · 💤 Müdigkeit.
  Ist die Leiste voll → ohnmächtig (Ragdoll). Mitspieler beleben per **E (halten)** wieder, sonst Tod nach ~100 s.
* **Klettern kostet Ausdauer** (Hängen < Bewegen < Hechtsprung). Eis rutscht und kostet mehr, Ranken/Wurzeln sparen, brüchiger Fels bricht,
  Überhänge sind teurer, Schneesturm erschwert alles. Ausdauer regeneriert nur beim Stehen/Sitzen.
* **Sturzschaden** nach Fallhöhe; ab ~26 m Ragdoll + Bewusstlosigkeit, ab ~58 m tödlich. Wasser fängt jeden Sturz ab.
* **5 Biome**, nacheinander: Strand → Dschungel → Alpin/Schnee → Vulkan → Gipfel. Dazwischen **Plateaus mit Lagerfeuer** (Checkpoint,
  wärmt, Marshmallows rösten, bringt Tote zurück). Am Gipfel die **Signalfackel** zünden → Rettung → Zusammenfassung + Abzeichen (localStorage).
* **Items:** Beeren (Farb→Wirkung pro Seed zufällig!), Pilze (zufällige Effekte), Riegel, Konserven, Marshmallows · Seil, Kletterhaken, Seilwerfer, Kreide ·
  Verband, Erste-Hilfe-Kit, Gegenmittel, Wärmepack, Totem (Wiederbeleben) · Fackel, Kompass, Fernglas, Signalfackel.
  3 Hotbar-Slots + Rucksack (4 Slots). Gepäckstücke öffnen sich und spucken ihre Items physikalisch aus.

## Architektur
```
src/
  data/     balance.ts (ALLE Balancing-Werte), items.ts (Item-Definitionen, Loot-Tabellen)
  world/    rng, noise, worldgen (Profil + 3D-Noise-SDF, Content-Platzierung), mesher (Surface Nets),
            meshWorker, terrain (Chunk-Streaming + Rapier-Collider im Nahbereich), scenery, sky (Tag/Nacht, Wetter, Partikel), physics
  player/   controller (kinematisch: Laufen, Klettern, Seil, Schwimmen), avatar (Low-Poly + prozedurale Animation), ragdoll (Rapier)
  climb/    (Kletterlogik liegt im Controller; Platzhalter für Erweiterungen)
  status/   status (Ausdauer + Statuseffekte)
  items/    inventory, worlditems (Rapier-Items, Besitzer-Simulation), models
  net/      net (PeerJS, Host-autoritativ, Stern-Topologie, Roomcode)
  ui/       ui (Liquid-Glass-HUD, Menüs, Lobby), settings, achievements, style.css
  audio/    audio (prozedural über Web Audio)
  game.ts   Hauptschleife, Spiellogik, Events
```
* **Deterministische Welt:** `World(seed)` nutzt ausschließlich einen eigenen Seeded-RNG (`world/rng.ts`) und seeded Simplex-Noise –
  *kein* `Math.random`. Gleicher Seed = exakt gleiche Insel, Gepäck, Beeren-/Pilzwirkungen auf allen Clients.
* **Terrain:** Radialprofil (Strand, Wände, Simse, Plateaus) mit Domain-Warp + 3D-Noise als **Signed-Distance-Field** → echte Überhänge,
  Kamine und Spalten. Meshing per Surface Nets in Web-Workern (chunkweise, nahtlos). Der Spieler kollidiert direkt gegen das SDF
  (kein Collider nötig); Rapier-Trimesh-Collider existieren nur im Nahbereich für Items, Steine und Ragdolls.
* **Multiplayer:** Host verteilt Seed, validiert Items/Gepäck/Lagerfeuer/Wiederbeleben und broadcastet Events (zuverlässig).
  Jeder Client simuliert sich selbst und sendet ~20×/s Zustand; andere werden interpoliert. Solo läuft komplett ohne Netzwerk
  (der lokale Spieler ist dann sein eigener Host). Verbindungsabbrüche werden per Close-Event **und** Timeout erkannt
  (Spieler verschwindet; Host-Verlust → Meldung und Rückkehr ins Menü). Maximal 4 Spieler, Beitritt nur in der Lobby.

## Tests (headless, Playwright)
Mit laufendem `npm run preview -- --port 4173`:
```bash
node scripts/smoke.mjs        # Start + Screenshot
node scripts/climbtest.mjs    # Laufen, Greifen, Klettern, Ausdauer
node scripts/systems.mjs      # Sturz/KO/Tod/Respawn, Gepäck, Items, Essen, Status, Lagerfeuer
node scripts/rope.mjs         # Seil an Kante setzen und hochklettern
node scripts/assist.mjs       # Hand reichen
node scripts/finale.mjs       # Lava, Signalfackel, Rettung, Zusammenfassung, Abzeichen
node scripts/multi.mjs        # 2 Browser: Lobby, Sync, Events, Wiederbeleben, Disconnect (öffentlicher PeerJS-Server)
node scripts/perf.mjs high    # Triangle-/Speicher-Budget je Qualitätsstufe
```
Mit `?debug` in der URL steht `window.__sr`/`window.__game` zum Testen bereit.

## Bekannte Grenzen / Roadmap
* **Proximity-Voice-Chat** (WebRTC-Audio) ist als eigener Meilenstein vorgesehen, aber noch nicht umgesetzt.
* PeerJS `reliable:false` ist nur *ungeordnet*, nicht verlustbehaftet; für 4 Spieler reicht das. Hinter strengen NATs ohne TURN kann der Verbindungsaufbau scheitern.
* Ragdoll-Physik ist rein lokal (Mitspieler sehen einen liegenden/taumelnden Körper statt der exakten Ragdoll).
* Kein Beitritt mitten in laufender Runde.
