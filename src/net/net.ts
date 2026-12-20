import Peer, { DataConnection } from 'peerjs';
import { BAL } from '../data/balance';
import { randomCode } from '../world/rng';

export interface PlayerInfo { id: string; name: string; color: number; ready: boolean; host: boolean }
export interface NetHandlers {
  lobby(players: PlayerInfo[]): void;
  start(seed: string, t0: number): void;
  event(k: string, d: any, from: string): void;       // Broadcast vom Host (oder Request, wenn wir Host sind)
  state(id: string, s: any): void;
  left(id: string): void;
  hostLost(reason: string): void;
  error(msg: string): void;
}
interface Link { rel?: DataConnection; fast?: DataConnection }

/** Host-autoritatives Netz (Stern-Topologie) über PeerJS/WebRTC. */
export class Net {
  peer: Peer | null = null;
  isHost = false;
  myId = '';
  code = '';
  players: PlayerInfo[] = [];
  inGame = false;
  private links = new Map<string, Link>();
  private hostLink: Link = {};
  h!: NetHandlers;
  private me!: { name: string; color: number };
  closed = false;

  private hostPeerId(code: string) { return BAL.net.peerPrefix + code.toUpperCase(); }

  async host(name: string, color: number): Promise<string> {
    this.me = { name, color }; this.isHost = true;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomCode(6);
      try {
        await this.openPeer(this.hostPeerId(code));
        this.code = code; this.myId = this.peer!.id;
        this.players = [{ id: this.myId, name, color, ready: true, host: true }];
        this.peer!.on('connection', (c) => this.onIncoming(c));
        this.peer!.on('disconnected', () => { try { this.peer?.reconnect(); } catch { /* ignore */ } });
        return code;
      } catch (e: any) {
        if (e?.type === 'unavailable-id') continue;
        throw new Error('Verbindung zum Vermittlungsserver fehlgeschlagen (' + (e?.type || e?.message || e) + ')');
      }
    }
    throw new Error('Kein freier Raumcode gefunden – bitte erneut versuchen.');
  }

  private openPeer(id?: string): Promise<void> {
    return new Promise((res, rej) => {
      const p = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
      this.peer = p;
      const to = setTimeout(() => rej(new Error('Zeitüberschreitung beim Vermittlungsserver')), 12000);
      p.on('open', () => { clearTimeout(to); res(); });
      p.on('error', (e: any) => { clearTimeout(to); if (!this.myId) rej(e); else this.h?.error(String(e?.type || e)); });
    });
  }

  async join(code: string, name: string, color: number): Promise<void> {
    this.me = { name, color }; this.isHost = false; this.code = code.toUpperCase();
    await this.openPeer();
    this.myId = this.peer!.id;
    const hostId = this.hostPeerId(this.code);
    await new Promise<void>((res, rej) => {
      const to = setTimeout(() => rej(new Error('Raum nicht gefunden oder Host nicht erreichbar.')), 12000);
      const rel = this.peer!.connect(hostId, { reliable: true, metadata: { kind: 'rel', name, color } });
      this.hostLink.rel = rel;
      rel.on('open', () => { clearTimeout(to); rel.send({ t: 'hello', name, color }); res(); });
      rel.on('data', (m: any) => this.onData(m, hostId));
      rel.on('close', () => { if (!this.closed) this.h.hostLost('Der Host hat die Verbindung getrennt.'); });
      rel.on('error', () => { clearTimeout(to); rej(new Error('Verbindung zum Host fehlgeschlagen.')); });
      this.peer!.on('error', (e: any) => { if (e?.type === 'peer-unavailable') { clearTimeout(to); rej(new Error('Raum nicht gefunden – prüfe den Code.')); } });
      const fast = this.peer!.connect(hostId, { reliable: false, metadata: { kind: 'fast' } });
      this.hostLink.fast = fast;
      fast.on('data', (m: any) => this.onData(m, hostId));
    });
  }

  // ---- Host: eingehende Verbindungen ----
  private onIncoming(c: DataConnection) {
    const kind = c.metadata?.kind;
    if (kind === 'rel') {
      c.on('open', () => {
        if (this.inGame) { c.send({ t: 'reject', reason: 'Die Runde läuft bereits.' }); setTimeout(() => c.close(), 300); return; }
        if (this.players.length >= BAL.net.maxPlayers) { c.send({ t: 'reject', reason: 'Der Raum ist voll (max. 4).' }); setTimeout(() => c.close(), 300); return; }
        const id = c.peer;
        const l = this.links.get(id) || {}; l.rel = c; this.links.set(id, l);
        this.players.push({ id, name: String(c.metadata.name || 'Spieler').slice(0, 14), color: c.metadata.color | 0, ready: false, host: false });
        c.send({ t: 'welcome', id });
        this.broadcastLobby();
      });
      c.on('data', (m: any) => this.onData(m, c.peer));
      c.on('close', () => this.dropPlayer(c.peer));
      c.on('error', () => this.dropPlayer(c.peer));
    } else {
      const l = this.links.get(c.peer) || {}; l.fast = c; this.links.set(c.peer, l);
      c.on('data', (m: any) => this.onData(m, c.peer));
    }
  }
  private dropPlayer(id: string) {
    const i = this.players.findIndex((p) => p.id === id); if (i < 0) return;
    this.players.splice(i, 1); this.links.delete(id);
    this.h.left(id); this.relayRel({ t: 'left', id }); this.broadcastLobby();
  }
  private broadcastLobby() { this.relayRel({ t: 'lobby', players: this.players }); this.h.lobby(this.players); }

  private relayRel(m: any, except?: string) { for (const [id, l] of this.links) if (id !== except && l.rel?.open) l.rel.send(m); }
  private relayFast(m: any, except?: string) { for (const [id, l] of this.links) if (id !== except) { const c = l.fast?.open ? l.fast : l.rel; if (c?.open) c.send(m); } }

  private onData(m: any, from: string) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'hello': break;
      case 'reject': this.closed = true; this.h.hostLost(m.reason || 'Abgelehnt'); break;
      case 'welcome': break;
      case 'lobby': this.players = m.players; this.h.lobby(this.players); break;
      case 'ready': if (this.isHost) { const p = this.players.find((q) => q.id === from); if (p) { p.ready = !!m.ready; this.broadcastLobby(); } } break;
      case 'start': this.inGame = true; this.h.start(m.seed, m.t0); break;
      case 'left': this.h.left(m.id); break;
      case 'ev': // Client → Host (Request) oder Host → Client (Broadcast)
        this.h.event(m.k, m.d, m.from || from); break;
      case 'st':
        if (this.isHost) { this.relayFast({ t: 'st', id: from, s: m.s }, from); this.h.state(from, m.s); }
        else this.h.state(m.id, m.s);
        break;
    }
  }

  // ---- Senden ----
  setReady(r: boolean) { if (this.isHost) return; this.hostLink.rel?.send({ t: 'ready', ready: r }); }
  startGame(seed: string) {
    if (!this.isHost) return; this.inGame = true; const t0 = Date.now();
    this.relayRel({ t: 'start', seed, t0 }); this.h.start(seed, t0);
  }
  /** Request an den Host (oder direkt lokal, wenn wir Host sind). */
  request(k: string, d: any) {
    if (this.isHost) this.h.event(k, d, this.myId);
    else this.hostLink.rel?.send({ t: 'ev', k, d });
  }
  /** Nur Host: Broadcast an alle Clients (lokale Anwendung macht der Aufrufer). */
  broadcast(k: string, d: any, from?: string) { if (this.isHost) this.relayRel({ t: 'ev', k, d, from: from || this.myId }); }
  sendState(s: any) {
    if (this.isHost) this.relayFast({ t: 'st', id: this.myId, s });
    else { const c = this.hostLink.fast?.open ? this.hostLink.fast : this.hostLink.rel; if (c?.open) c.send({ t: 'st', s }); }
  }
  get playerCount() { return this.players.length; }
  close() {
    this.closed = true;
    try { for (const l of this.links.values()) { l.rel?.close(); l.fast?.close(); } this.hostLink.rel?.close(); this.hostLink.fast?.close(); this.peer?.destroy(); } catch { /* ignore */ }
    this.peer = null; this.links.clear();
  }
}
